/* 2>nul & cls
@echo off
rem ---------------------------------------------------------------------------
rem  Vitraa Impressora
rem
rem  Este arquivo instala no Windows o programa que recebe os pedidos do painel
rem  do Vitraa e manda para a impressora. Da para ler tudo o que ele faz aqui:
rem  a parte de cima monta o programa com uma ferramenta que ja vem no Windows,
rem  e a de baixo e o proprio programa. Nao pede administrador, nao baixa nada
rem  e so conversa com https://vitraa.com.br, dentro deste computador.
rem
rem  Para tirar: Configuracoes, Aplicativos instalados, Vitraa Impressora.
rem ---------------------------------------------------------------------------
setlocal
title Vitraa Impressora
set "PASTA=%LOCALAPPDATA%\Vitraa Impressora"
set "CSC="
for %%A in (FrameworkArm64 Framework64 Framework) do if not defined CSC if exist "%SystemRoot%\Microsoft.NET\%%A\v4.0.30319\csc.exe" set "CSC=%SystemRoot%\Microsoft.NET\%%A\v4.0.30319\csc.exe"
echo.
echo   Vitraa Impressora
echo.
echo   Instalando. Leva alguns segundos...
if not defined CSC goto antigo
if not exist "%PASTA%" mkdir "%PASTA%"
"%CSC%" /nologo /codepage:65001 /target:winexe /optimize+ /out:"%PASTA%\instalador.exe" /r:System.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll "%~f0" > "%PASTA%\instalacao.txt" 2>&1
if errorlevel 1 goto falhou
start "" /wait "%PASTA%\instalador.exe" --instalar
if errorlevel 1 goto falhou
del /f /q "%PASTA%\instalador.exe" "%PASTA%\instalacao.txt" >nul 2>&1
echo.
echo   Pronto. Volte para o Vitraa no navegador e toque em Continuar.
echo   Esta janela fecha sozinha.
timeout /t 10 >nul 2>&1
exit /b 0

:antigo
echo.
echo   Este Windows e antigo demais para o programa.
echo   Volte para o Vitraa e escolha "Fazer do jeito manual".
goto fim

:falhou
echo.
echo   O Windows nao deixou instalar.
echo   Volte para o Vitraa e escolha "Fazer do jeito manual".
if exist "%PASTA%\instalacao.txt" type "%PASTA%\instalacao.txt"

:fim
echo.
pause
exit /b 1
*/
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Vitraa Impressora")]
[assembly: AssemblyProduct("Vitraa Impressora")]
[assembly: AssemblyCompany("Vitraa")]
[assembly: AssemblyDescription("Recebe os pedidos do painel do Vitraa e manda para a impressora")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace Vitraa
{
    /// <summary>Uma impressora que este computador alcança</summary>
    public class Device
    {
        public string Id;
        public string Name;
        /// <summary>fila do Windows, quando existe</summary>
        public string Queue;
        /// <summary>caminho do cabo USB, quando é por ele</summary>
        public string Path;
        /// <summary>USB001...</summary>
        public string Port;
        /// <summary>cupom, escritorio ou outra</summary>
        public string Kind;
        public bool On;
        /// <summary>driver da geração nova do Windows: o comando direto entra com outro nome</summary>
        public bool NewDriver;
    }

    public class Result
    {
        /// <summary>null = saiu</summary>
        public string Error;
        /// <summary>parte já tinha ido: repetir sozinho poderia imprimir em dobro</summary>
        public bool Partial;
        /// <summary>está na fila do Windows, esperando a impressora</summary>
        public bool Queued;
        /// <summary>a impressora respondeu como está</summary>
        public bool Talks;

        public static Result Fail(string error, bool partial) { return new Result { Error = error, Partial = partial }; }
    }

    public interface IPrinters
    {
        List<Device> List();
        /// <param name="check">pergunta antes se tem papel</param>
        Result Print(Device d, byte[] data, bool check);
        /// <summary>cria a fila do Windows para o cabo (o Windows pede autorização). null = deu certo</summary>
        string Prepare(Device d);
    }

    public interface IComputer
    {
        void KeepAwake();
        void SetStartup(bool on, string path, string browser);
        bool StartupOn();
    }

    // ------------------------------------------------------------------ comandos

    /// <summary>
    /// Só passa o que o painel do Vitraa manda: iniciar, alinhar, imagem, avançar e cortar. Abrir gaveta, trocar
    /// configuração da impressora ou qualquer outra coisa é recusado.
    /// </summary>
    public static class Commands
    {
        public static bool Allowed(byte[] b)
        {
            if (b == null || b.Length < 2) return false;
            return b[0] == 0x1B ? Receipt(b) : Label(b);
        }

        static bool Receipt(byte[] b)
        {
            if (b[1] != 0x40) return false;
            int i = 0;
            while (i < b.Length)
            {
                int left = b.Length - i;
                if (b[i] == 0x1B && left >= 2 && b[i + 1] == 0x40) i += 2;
                else if (b[i] == 0x1B && left >= 3 && b[i + 1] == 0x61 && b[i + 2] <= 2) i += 3;
                else if (b[i] == 0x1B && left >= 3 && b[i + 1] == 0x4A) i += 3;
                else if (b[i] == 0x1D && left >= 4 && b[i + 1] == 0x56 && b[i + 2] == 0x42) i += 4;
                else if (b[i] == 0x1D && left >= 8 && b[i + 1] == 0x76 && b[i + 2] == 0x30 && b[i + 3] == 0)
                {
                    int size = (b[i + 4] | b[i + 5] << 8) * (b[i + 6] | b[i + 7] << 8);
                    if (size == 0 || size > left - 8) return false;
                    i += 8 + size;
                }
                else return false;
            }
            return true;
        }

        static readonly Regex Head = new Regex(@"\GSIZE [0-9.]{1,6} mm,[0-9.]{1,6} mm\r\nGAP [0-9.]{1,6} mm,0 mm\r\nDIRECTION 1\r\nCLS\r\nBITMAP [0-9]{1,4},[0-9]{1,4},([0-9]{1,3}),([0-9]{1,5}),0,", RegexOptions.CultureInvariant);
        const string Tail = "\r\nPRINT 1,1\r\n";

        static bool Label(byte[] b)
        {
            Encoding ascii = Encoding.GetEncoding(28591);
            int i = 0;
            while (i < b.Length)
            {
                Match m = Head.Match(ascii.GetString(b, i, Math.Min(200, b.Length - i)));
                if (!m.Success) return false;
                int size = int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture) * int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture);
                i += m.Length;
                if (size == 0 || size > b.Length - i - Tail.Length) return false;
                i += size;
                if (ascii.GetString(b, i, Tail.Length) != Tail) return false;
                i += Tail.Length;
            }
            return true;
        }
    }

    // ------------------------------------------------------------------ conversa com o painel

    /// <summary>
    /// Atende só dentro deste computador (127.0.0.1) e só o site do Vitraa: qualquer outro endereço de origem é recusado
    /// antes de se olhar o pedido.
    /// </summary>
    public class Server
    {
        public const int Version = 1;
        public static readonly int[] Ports = { 28371, 28372, 28373 };
        const int MaxHead = 16 * 1024;
        const int MaxBody = 2 * 1024 * 1024;
        const int MaxClients = 24;

        readonly string origin;
        readonly IPrinters printers;
        readonly IComputer computer;
        readonly object printing = new object();
        readonly Dictionary<string, Job> jobs = new Dictionary<string, Job>();
        readonly Queue<string> order = new Queue<string>();
        /// <summary>muda cada vez que o programa abre: por ele o painel sabe se a lista de envios ainda é a mesma</summary>
        readonly string run = Guid.NewGuid().ToString("N");
        TcpListener listener;
        int clients;

        class Job
        {
            public readonly ManualResetEvent Done = new ManualResetEvent(false);
            public Result Result;
        }

        class Request
        {
            public string Method;
            public string Path;
            public readonly Dictionary<string, string> Query = new Dictionary<string, string>();
            public readonly Dictionary<string, string> Head = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            public byte[] Body = new byte[0];
            public string Header(string name) { string v; return Head.TryGetValue(name, out v) ? v : ""; }
            public string Param(string name) { string v; return Query.TryGetValue(name, out v) ? v : ""; }
        }

        public Server(string origin, IPrinters printers, IComputer computer)
        {
            this.origin = origin;
            this.printers = printers;
            this.computer = computer;
        }

        public int Port { get; private set; }

        /// <summary>false = nenhuma das portas está livre</summary>
        public bool Start(int[] ports)
        {
            foreach (int port in ports)
            {
                TcpListener l = new TcpListener(IPAddress.Loopback, port);
                try
                {
                    l.ExclusiveAddressUse = true;
                    l.Start(32);
                }
                catch (SocketException) { continue; }
                listener = l;
                Port = port;
                Thread t = new Thread(Accept);
                t.IsBackground = true;
                t.Start();
                return true;
            }
            return false;
        }

        public void Stop() { if (listener != null) listener.Stop(); }

        void Accept()
        {
            for (;;)
            {
                TcpClient c;
                try { c = listener.AcceptTcpClient(); }
                catch (SocketException) { return; }
                catch (ObjectDisposedException) { return; }
                catch (InvalidOperationException) { return; }
                if (Interlocked.Increment(ref clients) > MaxClients)
                {
                    Interlocked.Decrement(ref clients);
                    c.Close();
                    continue;
                }
                Thread t = new Thread(Serve);
                t.IsBackground = true;
                t.Start(c);
            }
        }

        void Serve(object o)
        {
            TcpClient c = (TcpClient)o;
            try
            {
                c.ReceiveTimeout = 10000;
                c.SendTimeout = 10000;
                using (NetworkStream s = c.GetStream()) Answer(s, Read(s));
            }
            catch (IOException) { }
            catch (SocketException) { }
            catch (ObjectDisposedException) { }
            finally
            {
                c.Close();
                Interlocked.Decrement(ref clients);
            }
        }

        /// <summary>null = não dá para entender o pedido</summary>
        static Request Read(Stream s)
        {
            Stopwatch clock = Stopwatch.StartNew();
            MemoryStream all = new MemoryStream();
            byte[] buf = new byte[8192];
            int end = -1;
            while (end < 0)
            {
                int n = s.Read(buf, 0, buf.Length);
                if (n == 0 || clock.ElapsedMilliseconds > 10000) return null;
                all.Write(buf, 0, n);
                end = HeadEnd(all.GetBuffer(), (int)all.Length);
                if (end < 0 && all.Length > MaxHead) return null;
            }
            string[] lines = Encoding.ASCII.GetString(all.GetBuffer(), 0, end).Split(new[] { "\r\n" }, StringSplitOptions.None);
            string[] first = lines[0].Split(' ');
            if (first.Length != 3 || !first[2].StartsWith("HTTP/1.", StringComparison.Ordinal) || !first[1].StartsWith("/", StringComparison.Ordinal)) return null;
            Request r = new Request { Method = first[0] };
            int q = first[1].IndexOf('?');
            r.Path = q < 0 ? first[1] : first[1].Substring(0, q);
            if (q >= 0)
                foreach (string pair in first[1].Substring(q + 1).Split('&'))
                {
                    int eq = pair.IndexOf('=');
                    if (eq > 0) r.Query[Uri.UnescapeDataString(pair.Substring(0, eq))] = Uri.UnescapeDataString(pair.Substring(eq + 1).Replace('+', ' '));
                }
            for (int i = 1; i < lines.Length; i++)
            {
                int colon = lines[i].IndexOf(':');
                if (colon <= 0) return null;
                string name = lines[i].Substring(0, colon).Trim();
                // cabeçalho repetido: não se escolhe entre dois valores
                if (r.Head.ContainsKey(name)) return null;
                r.Head[name] = lines[i].Substring(colon + 1).Trim();
            }
            if (r.Head.ContainsKey("Transfer-Encoding")) return null;
            int size = 0;
            string length = r.Header("Content-Length");
            if (length != "" && (!int.TryParse(length, NumberStyles.None, CultureInfo.InvariantCulture, out size) || size > MaxBody)) return null;
            byte[] body = new byte[size];
            int have = Math.Min(size, (int)all.Length - end - 4);
            Buffer.BlockCopy(all.GetBuffer(), end + 4, body, 0, have);
            while (have < size)
            {
                int n = s.Read(body, have, size - have);
                if (n == 0 || clock.ElapsedMilliseconds > 30000) return null;
                have += n;
            }
            r.Body = body;
            return r;
        }

        static int HeadEnd(byte[] b, int n)
        {
            for (int i = 0; i + 3 < n; i++)
                if (b[i] == 13 && b[i + 1] == 10 && b[i + 2] == 13 && b[i + 3] == 10) return i;
            return -1;
        }

        void Answer(Stream s, Request r)
        {
            if (r == null) { Send(s, 400, "{\"erro\":\"pedido\"}", false); return; }
            string host = r.Header("Host");
            // o nome também é conferido: um site malicioso pode apontar o próprio endereço para este computador
            if (r.Header("Origin") != origin || (host != "127.0.0.1:" + Port && host != "localhost:" + Port))
            {
                Send(s, 403, "{\"erro\":\"origem\"}", false);
                return;
            }
            if (r.Method == "OPTIONS") { Send(s, 204, "", true); return; }
            try
            {
                if (r.Method == "GET" && r.Path == "/estado") Send(s, 200, State(r), true);
                else if (r.Method == "POST" && r.Path == "/imprimir") Print(s, r);
                else if (r.Method == "POST" && r.Path == "/preparar") Prepare(s, r);
                else if (r.Method == "POST" && r.Path == "/abrir") Startup(s, r);
                else Send(s, 404, "{\"erro\":\"caminho\"}", true);
            }
            catch (IOException) { throw; }
            catch (Exception)
            {
                Send(s, 500, "{\"erro\":\"interno\"}", true);
            }
        }

        string State(Request r)
        {
            if (r.Param("acordado") == "1") computer.KeepAwake();
            StringBuilder j = new StringBuilder("{\"app\":\"vitraa-impressora\",\"versao\":" + Version + ",\"inicio\":\"" + run + "\",\"abrir\":" + Bool(computer.StartupOn()) + ",\"impressoras\":[");
            bool first = true;
            foreach (Device d in printers.List())
            {
                if (!first) j.Append(',');
                first = false;
                j.Append("{\"id\":" + Text(d.Id) + ",\"nome\":" + Text(d.Name) + ",\"tipo\":" + Text(d.Kind) + ",\"usb\":" + Bool(d.Path != null) + ",\"fila\":" + Bool(d.Queue != null) + ",\"ligada\":" + Bool(d.On) + "}");
            }
            return j.Append("]}").ToString();
        }

        Device Find(string id)
        {
            List<Device> all = printers.List();
            foreach (Device d in all) if (d.Id == id) return d;
            // trocou o cabo de entrada: o Windows dá outro endereço para a mesma impressora
            string same = Model(id);
            if (same == null) return null;
            Device found = null;
            foreach (Device d in all)
                if (Model(d.Id) == same)
                {
                    if (found != null) return null;
                    found = d;
                }
            return found;
        }

        static string Model(string id)
        {
            Match m = Regex.Match(id, "^usb:(vid_[0-9a-f]{4}&pid_[0-9a-f]{4})", RegexOptions.CultureInvariant);
            return m.Success ? m.Groups[1].Value : null;
        }

        void Print(Stream s, Request r)
        {
            string key = r.Param("envio");
            if (!Regex.IsMatch(key, @"^[A-Za-z0-9-]{8,64}\z")) { Send(s, 400, "{\"erro\":\"envio\"}", true); return; }
            if (!Commands.Allowed(r.Body)) { Send(s, 400, "{\"erro\":\"comando\"}", true); return; }
            Job job;
            bool mine = false;
            lock (jobs)
            {
                if (!jobs.TryGetValue(key, out job))
                {
                    mine = true;
                    job = new Job();
                    jobs[key] = job;
                    order.Enqueue(key);
                    while (order.Count > 200) jobs.Remove(order.Dequeue());
                }
            }
            if (mine)
            {
                Result result = Result.Fail("interno", true);
                try
                {
                    lock (printing)
                    {
                        Device d = Find(r.Param("impressora"));
                        result = d == null || !d.On ? Result.Fail("desligada", false) : printers.Print(d, r.Body, r.Param("confere") == "1");
                    }
                }
                finally
                {
                    job.Result = result;
                    // nada saiu: a mesma tentativa pode ser repetida
                    if (result.Error != null && !result.Partial) lock (jobs) jobs.Remove(key);
                    job.Done.Set();
                }
            }
            else job.Done.WaitOne();
            Result x = job.Result;
            Send(s, x.Error == null ? 200 : 409, "{\"erro\":" + (x.Error == null ? "null" : Text(x.Error)) + ",\"parcial\":" + Bool(x.Partial) + ",\"naFila\":" + Bool(x.Queued) + ",\"responde\":" + Bool(x.Talks) + "}", true);
        }

        void Prepare(Stream s, Request r)
        {
            Device d = Find(r.Param("impressora"));
            string error = d == null ? "desligada" : d.Queue != null ? null : printers.Prepare(d);
            Send(s, error == null ? 200 : 409, "{\"erro\":" + (error == null ? "null" : Text(error)) + "}", true);
        }

        void Startup(Stream s, Request r)
        {
            string path = r.Param("caminho");
            if (!Regex.IsMatch(path, @"^/(painel/pedidos|equipe/[a-z0-9-]{1,80})\z")) { Send(s, 400, "{\"erro\":\"caminho\"}", true); return; }
            string agent = r.Header("User-Agent");
            computer.SetStartup(r.Param("ligado") == "1", path, agent.Contains("Edg/") ? "msedge.exe" : agent.Contains("Chrome/") ? "chrome.exe" : "");
            Send(s, 200, "{\"erro\":null}", true);
        }

        void Send(Stream s, int status, string body, bool known)
        {
            byte[] b = Encoding.UTF8.GetBytes(body);
            StringBuilder h = new StringBuilder("HTTP/1.1 " + status + " " + (status < 300 ? "OK" : "Erro") + "\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n");
            if (known) h.Append("Access-Control-Allow-Origin: " + origin + "\r\nVary: Origin\r\nAccess-Control-Allow-Methods: GET, POST\r\nAccess-Control-Allow-Headers: Content-Type\r\nAccess-Control-Allow-Private-Network: true\r\nAccess-Control-Allow-Local-Network: true\r\nAccess-Control-Max-Age: 600\r\n");
            if (status != 204) h.Append("Content-Type: application/json; charset=utf-8\r\nContent-Length: " + b.Length + "\r\n");
            byte[] head = Encoding.ASCII.GetBytes(h.Append("\r\n").ToString());
            s.Write(head, 0, head.Length);
            if (status != 204) s.Write(b, 0, b.Length);
            s.Flush();
        }

        static string Bool(bool b) { return b ? "true" : "false"; }

        public static string Text(string t)
        {
            StringBuilder j = new StringBuilder("\"");
            foreach (char ch in t ?? "")
                if (ch == '"' || ch == '\\') j.Append('\\').Append(ch);
                else if (ch < ' ' || ch > '~') j.Append("\\u").Append(((int)ch).ToString("x4", CultureInfo.InvariantCulture));
                else j.Append(ch);
            return j.Append('"').ToString();
        }
    }

    // ------------------------------------------------------------------ impressoras

    public static class Names
    {
        /// <summary>
        /// cupom: pelo nome é de cupom ou etiqueta. escritorio: folha A4, nunca é escolhida sozinha (os comandos de cupom
        /// sairiam como páginas de símbolos). outra: não dá para saber.
        /// </summary>
        public static string Kind(string name, string commands)
        {
            string n = " " + (name ?? "").ToUpperInvariant().Replace('_', ' ') + " ";
            string c = (commands ?? "").ToUpperInvariant();
            if (Regex.IsMatch(n, @"\b(POS|TM[- ]?[TULM]\d|MP[- ]?\d{4}|I[789]\b|I9 ?FULL|XP[- ]?\w?\d|GP[- ]|ZJ[- ]|OIA|THERMAL|TERMICA|RECEIPT|CUPOM|LABEL|ETIQUETA|ZEBRA|ZDESIGNER|ARGOX|BEMATECH|ELGIN|DARUMA|SWEDA|TANCA|DIEBOLD|CONTROL ?ID|GERTEC|KNUP|TSC|TSP\d|QL-)")) return "cupom";
            if (Regex.IsMatch(n, @"\b(80|58) ?(MM|PRINTER)|PRINTER[- ]?(80|58)\b|\bPT[- ]?\d{3}\b")) return "cupom";
            if (Regex.IsMatch(c, "PCL|PJL|POSTSCRIPT|\\bPS\\b|PDF|URF|PWG|ESCPL2|ESCPR|BJL|BJRASTER")) return "escritorio";
            if (Regex.IsMatch(n, @"\b(HP|HEWLETT|LASERJET|DESKJET|OFFICEJET|EPSON|CANON|PIXMA|BROTHER|LEXMARK|XEROX|KYOCERA|SAMSUNG|RICOH|OKI|PANTUM|KONICA|SHARP|DELL)\b")) return "escritorio";
            return "outra";
        }

        /// <summary>filas que não são papel: PDF, fax, OneNote</summary>
        public static bool Virtual(string queue, string port, string driver)
        {
            string p = (port ?? "").ToUpperInvariant();
            string d = ((queue ?? "") + " " + (driver ?? "")).ToUpperInvariant();
            return p == "FILE:" || p == "PORTPROMPT:" || p == "NUL:" || p == "NUL" || p == "SHRFAX:" || p.StartsWith("ONENOTE", StringComparison.Ordinal) || p.StartsWith("MICROSOFT.", StringComparison.Ordinal) || p.StartsWith("TS", StringComparison.Ordinal) && Regex.IsMatch(p, @"^TS\d+\z") || Regex.IsMatch(d, @"\bPDF\b|\bXPS\b|ONENOTE|\bFAX\b|ANYDESK|TEAMVIEWER");
        }

        /// <summary>USBPRINT\POS-80_PRINTER\7&amp;abc → POS-80 PRINTER</summary>
        public static string FromDevice(string id)
        {
            string[] parts = (id ?? "").Split('\\');
            string n = parts.Length > 1 ? Regex.Replace(parts[1], "_+", " ").Trim() : "";
            return n == "" || Regex.IsMatch(n, "^(UNKNOWN|NONAME)", RegexOptions.IgnoreCase) ? "Impressora USB" : n;
        }

        /// <summary>um campo da ficha que a impressora entrega pelo cabo: "MFG:x;MDL:y;CMD:z;"</summary>
        public static string Field(string card, params string[] names)
        {
            foreach (string part in (card ?? "").Split(';'))
            {
                int colon = part.IndexOf(':');
                if (colon > 0 && Array.IndexOf(names, part.Substring(0, colon).Trim().ToUpperInvariant()) >= 0) return part.Substring(colon + 1).Trim();
            }
            return "";
        }
    }

    public class WindowsPrinters : IPrinters
    {
        /// <summary>parou no meio de uma imagem: a impressora ainda espera o resto dela antes do próximo comando</summary>
        readonly HashSet<string> cut = new HashSet<string>();
        const int WriteMs = 20000;
        /// <summary>cabe uma faixa inteira da imagem na impressora mais larga; zero é papel em branco</summary>
        const int Fill = 128 * 156;

        public List<Device> List()
        {
            List<Queue> queues = Queues();
            List<Device> found = new List<Device>();
            HashSet<string> used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (Device d in Usb())
            {
                foreach (Queue q in queues)
                    if (d.Port != null && Array.IndexOf(q.Port.ToUpperInvariant().Split(','), d.Port.ToUpperInvariant()) >= 0)
                    {
                        used.Add(q.Name);
                        // duas filas na mesma entrada: fica a que está funcionando
                        if (d.Queue != null && !q.Ready) continue;
                        d.Queue = q.Ready ? q.Name : null;
                        d.NewDriver = q.NewDriver;
                        if (q.Ready) d.Name = q.Name;
                        string kind = Names.Kind(q.Name + " " + q.Driver, "");
                        if (d.Kind == "outra") d.Kind = kind;
                    }
                found.Add(d);
            }
            foreach (Queue q in queues)
            {
                if (used.Contains(q.Name) || Names.Virtual(q.Name, q.Port, q.Driver)) continue;
                // fila de um cabo USB que não está ligado agora
                bool gone = Regex.IsMatch(q.Port, @"^USB\d+\z", RegexOptions.IgnoreCase);
                found.Add(new Device { Id = "fila:" + q.Name, Name = q.Name, Queue = q.Name, Port = q.Port, Kind = Names.Kind(q.Name + " " + q.Driver, ""), On = q.Ready && !gone, NewDriver = q.NewDriver });
            }
            return found;
        }

        public Result Print(Device d, byte[] data, bool check)
        {
            bool talks = false;
            if (check && d.Path != null)
            {
                int status = LptStatus(d.Path);
                if (status >= 0)
                {
                    // 0x20: sem papel · 0x08: sem erro · 0x10: pronta
                    if ((status & 0x20) != 0) return Result.Fail("papel", false);
                    if ((status & 0x08) == 0) return Result.Fail("aviso", false);
                    talks = true;
                }
            }
            Result r = d.Queue != null ? Spool(d, data) : Direct(d, data);
            r.Talks = talks;
            return r;
        }

        // ---------------- pela fila do Windows

        class Queue
        {
            public string Name;
            public string Port;
            public string Driver;
            public bool Ready;
            public bool NewDriver;
        }

        static List<Queue> Queues()
        {
            List<Queue> all = new List<Queue>();
            int size, count;
            Native.EnumPrinters(2, null, 2, IntPtr.Zero, 0, out size, out count);
            if (size <= 0) return all;
            IntPtr buf = Marshal.AllocHGlobal(size);
            try
            {
                if (!Native.EnumPrinters(2, null, 2, buf, size, out size, out count)) return all;
                int step = Marshal.SizeOf(typeof(Native.PrinterInfo2));
                for (int i = 0; i < count; i++)
                {
                    Native.PrinterInfo2 p = (Native.PrinterInfo2)Marshal.PtrToStructure(new IntPtr(buf.ToInt64() + i * step), typeof(Native.PrinterInfo2));
                    // 0x400: "usar offline" · 0x1 pausada · 0x80 offline
                    bool ready = (p.Attributes & 0x400) == 0 && (p.Status & 0x81) == 0;
                    all.Add(new Queue { Name = p.PrinterName ?? "", Port = p.PortName ?? "", Driver = p.DriverName ?? "", Ready = ready, NewDriver = IsNewDriver(p.PrinterName) });
                }
            }
            finally { Marshal.FreeHGlobal(buf); }
            return all;
        }

        static bool IsNewDriver(string queue)
        {
            IntPtr h;
            if (!Native.OpenPrinter(queue, out h, IntPtr.Zero)) return false;
            try
            {
                int size;
                Native.GetPrinterDriver(h, null, 2, IntPtr.Zero, 0, out size);
                if (size <= 0) return false;
                IntPtr buf = Marshal.AllocHGlobal(size);
                try { return Native.GetPrinterDriver(h, null, 2, buf, size, out size) && Marshal.ReadInt32(buf) == 4; }
                finally { Marshal.FreeHGlobal(buf); }
            }
            finally { Native.ClosePrinter(h); }
        }

        static Result Spool(Device d, byte[] data)
        {
            IntPtr h;
            if (!Native.OpenPrinter(d.Queue, out h, IntPtr.Zero)) return Result.Fail("desligada", false);
            try
            {
                Native.DocInfo doc = new Native.DocInfo { Name = "Pedido Vitraa", Type = d.NewDriver ? "XPS_PASS" : "RAW" };
                int job = Native.StartDocPrinter(h, 1, doc);
                if (job == 0) return Result.Fail("fila", false);
                bool ok = Native.StartPagePrinter(h);
                for (int at = 0; ok && at < data.Length; )
                {
                    byte[] part = new byte[Math.Min(65536, data.Length - at)];
                    Buffer.BlockCopy(data, at, part, 0, part.Length);
                    int wrote;
                    ok = Native.WritePrinter(h, part, part.Length, out wrote) && wrote > 0;
                    at += wrote;
                }
                if (!ok)
                {
                    // o que já entrou na fila não pode sair pela metade
                    Native.SetJob(h, job, 0, IntPtr.Zero, 5);
                    Native.EndDocPrinter(h);
                    return Result.Fail("fila", false);
                }
                Native.EndPagePrinter(h);
                if (!Native.EndDocPrinter(h)) return Result.Fail("fila", true);
                return new Result { Queued = !Finished(h, job) };
            }
            finally { Native.ClosePrinter(h); }
        }

        /// <summary>o trabalho some da fila quando a impressora recebe tudo</summary>
        static bool Finished(IntPtr h, int job)
        {
            Stopwatch clock = Stopwatch.StartNew();
            while (clock.ElapsedMilliseconds < WriteMs)
            {
                int size;
                Native.GetJob(h, job, 1, IntPtr.Zero, 0, out size);
                if (size <= 0) return true;
                IntPtr buf = Marshal.AllocHGlobal(size);
                try
                {
                    if (!Native.GetJob(h, job, 1, buf, size, out size)) return true;
                    Native.JobInfo1 j = (Native.JobInfo1)Marshal.PtrToStructure(buf, typeof(Native.JobInfo1));
                    if ((j.Status & 0x1080) != 0) return true;
                }
                finally { Marshal.FreeHGlobal(buf); }
                Thread.Sleep(200);
            }
            return false;
        }

        // ---------------- direto pelo cabo

        Result Direct(Device d, byte[] data)
        {
            IntPtr h = Native.CreateFile(d.Path, 0xC0000000, 3, IntPtr.Zero, 3, 0x40000000, IntPtr.Zero);
            if (h == Native.Invalid)
            {
                int code = Marshal.GetLastWin32Error();
                return Result.Fail(code == 5 ? "acesso" : code == 32 || code == 170 ? "ocupada" : "desligada", false);
            }
            try
            {
                if (cut.Contains(d.Id))
                {
                    int filled = 0;
                    if (!Write(h, new byte[Fill], ref filled)) return Result.Fail("parada", false);
                    cut.Remove(d.Id);
                }
                int sent = 0;
                if (Write(h, data, ref sent)) return new Result();
                if (sent == 0) return Result.Fail("parada", false);
                cut.Add(d.Id);
                return Result.Fail("parada", true);
            }
            finally { Native.CloseHandle(h); }
        }

        static bool Write(IntPtr h, byte[] data, ref int sent)
        {
            while (sent < data.Length)
            {
                int size = Math.Min(4096, data.Length - sent);
                int went = Overlapped(size, WriteMs, data, sent, delegate(IntPtr buf, IntPtr o) { return Native.WriteFile(h, buf, size, IntPtr.Zero, o); }, h);
                if (went > 0) sent += went;
                if (went != size) return false;
            }
            return true;
        }

        delegate bool Start(IntPtr buf, IntPtr overlapped);

        /// <summary>uma operação com prazo. Devolve quantos bytes foram, ou -1</summary>
        static int Overlapped(int size, int ms, byte[] data, int from, Start start, IntPtr h)
        {
            IntPtr buf = Marshal.AllocHGlobal(size);
            IntPtr o = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(NativeOverlapped)));
            ManualResetEvent done = new ManualResetEvent(false);
            bool stuck = false;
            try
            {
                Marshal.Copy(data, from, buf, size);
                NativeOverlapped n = new NativeOverlapped();
                n.EventHandle = done.SafeWaitHandle.DangerousGetHandle();
                Marshal.StructureToPtr(n, o, false);
                bool now = start(buf, o);
                if (!now && Marshal.GetLastWin32Error() != 997) return -1;
                if (!now && !done.WaitOne(ms))
                {
                    Native.CancelIoEx(h, o);
                    // o driver não largou: a memória fica com ele, e não se mexe mais nela
                    if (!done.WaitOne(3000)) { stuck = true; return -1; }
                }
                int went;
                bool ok = Native.GetOverlappedResult(h, o, out went, false);
                if (went > 0) Marshal.Copy(buf, data, from, went);
                return ok || went > 0 ? went : -1;
            }
            finally
            {
                if (!stuck)
                {
                    Marshal.FreeHGlobal(buf);
                    Marshal.FreeHGlobal(o);
                    done.Close();
                }
            }
        }

        /// <summary>como ela está agora. -1 = não disse</summary>
        static int LptStatus(string path)
        {
            byte[] b = Ask(path, 0x220030, 1);
            return b == null || b.Length < 1 ? -1 : b[0];
        }

        static string Card(string path)
        {
            byte[] b = Ask(path, 0x220034, 1024);
            return b == null || b.Length < 3 ? "" : Encoding.ASCII.GetString(b, 2, b.Length - 2).TrimEnd('\0');
        }

        static byte[] Ask(string path, uint code, int size)
        {
            IntPtr h = Native.CreateFile(path, 0xC0000000, 3, IntPtr.Zero, 3, 0x40000000, IntPtr.Zero);
            if (h == Native.Invalid) return null;
            try
            {
                byte[] data = new byte[size];
                int got = Overlapped(size, 1500, data, 0, delegate(IntPtr buf, IntPtr o) { return Native.DeviceIoControl(h, code, IntPtr.Zero, 0, buf, size, IntPtr.Zero, o); }, h);
                if (got <= 0) return null;
                Array.Resize(ref data, got);
                return data;
            }
            finally { Native.CloseHandle(h); }
        }

        /// <summary>a ficha não muda com a impressora ligada: pergunta uma vez</summary>
        readonly Dictionary<string, string> cards = new Dictionary<string, string>();

        List<Device> Usb()
        {
            List<Device> all = new List<Device>();
            Guid kind = new Guid("28d78fad-5a12-11d1-ae5b-0000f803a8c2");
            IntPtr set = Native.SetupDiGetClassDevs(ref kind, IntPtr.Zero, IntPtr.Zero, 0x12);
            if (set == Native.Invalid) return all;
            try
            {
                for (int i = 0; ; i++)
                {
                    Native.InterfaceData face = new Native.InterfaceData();
                    face.Size = Marshal.SizeOf(face);
                    if (!Native.SetupDiEnumDeviceInterfaces(set, IntPtr.Zero, ref kind, i, ref face)) break;
                    int size;
                    Native.SetupDiGetDeviceInterfaceDetail(set, ref face, IntPtr.Zero, 0, out size, IntPtr.Zero);
                    if (size <= 0) continue;
                    IntPtr buf = Marshal.AllocHGlobal(size);
                    try
                    {
                        Marshal.WriteInt32(buf, IntPtr.Size == 8 ? 8 : 6);
                        Native.DeviceData dev = new Native.DeviceData();
                        dev.Size = Marshal.SizeOf(dev);
                        if (!Native.SetupDiGetDeviceInterfaceDetail(set, ref face, buf, size, out size, ref dev)) continue;
                        string path = Marshal.PtrToStringUni(new IntPtr(buf.ToInt64() + 4));
                        string child = Child(dev.Instance);
                        string card;
                        lock (cards) if (!cards.TryGetValue(path, out card)) cards[path] = card = Card(path);
                        string name = Names.FromDevice(child);
                        string model = Names.Field(card, "MDL", "MODEL");
                        if (name == "Impressora USB" && model != "") name = model;
                        all.Add(new Device { Id = UsbId(path), Name = name, Path = path, Port = PortOf(set, ref face, child), Kind = Names.Kind(name + " " + model + " " + Names.Field(card, "MFG", "MANUFACTURER"), Names.Field(card, "CMD", "COMMAND SET")), On = true });
                    }
                    finally { Marshal.FreeHGlobal(buf); }
                }
            }
            finally { Native.SetupDiDestroyDeviceInfoList(set); }
            return all;
        }

        /// <summary>\\?\usb#vid_0416&amp;pid_5011#abc#{...} → usb:vid_0416&amp;pid_5011#abc</summary>
        public static string UsbId(string path)
        {
            string p = path.ToLowerInvariant();
            int from = p.IndexOf("vid_", StringComparison.Ordinal);
            int to = p.LastIndexOf('#');
            return "usb:" + (from >= 0 && to > from ? p.Substring(from, to - from) : p);
        }

        static string Child(int instance)
        {
            int child;
            if (Native.CM_Get_Child(out child, instance, 0) != 0) return "";
            StringBuilder id = new StringBuilder(400);
            return Native.CM_Get_Device_ID(child, id, id.Capacity, 0) == 0 ? id.ToString() : "";
        }

        static string PortOf(IntPtr set, ref Native.InterfaceData face, string child)
        {
            IntPtr key = Native.SetupDiOpenDeviceInterfaceRegKey(set, ref face, 0, 0x20019);
            if (key != Native.Invalid)
                using (RegistryKey k = RegistryKey.FromHandle(new Microsoft.Win32.SafeHandles.SafeRegistryHandle(key, true)))
                {
                    object n = k.GetValue("Port Number");
                    if (n is int) return ((k.GetValue("Base Name") as string) ?? "USB") + ((int)n).ToString("000", CultureInfo.InvariantCulture);
                }
            Match m = Regex.Match(child, @"&(USB\d{3})\z", RegexOptions.IgnoreCase);
            return m.Success ? m.Groups[1].Value : null;
        }

        // ---------------- fila nova, quando o Windows não deixa escrever direto no cabo

        public string Prepare(Device d)
        {
            if (d.Port == null || !Regex.IsMatch(d.Port, @"^USB\d{3}\z", RegexOptions.IgnoreCase)) return "preparo";
            string name = "Vitraa Cupom";
            List<Queue> queues = Queues();
            for (int n = 2; queues.Exists(delegate(Queue q) { return string.Equals(q.Name, name, StringComparison.OrdinalIgnoreCase); }); n++) name = "Vitraa Cupom " + n;
            return CreateQueue(name, d.Port, true);
        }

        /// <summary>driver de texto que já vem no Windows: passa os comandos sem mexer neles. O Windows ARM não traz esse driver</summary>
        public static string CreateQueue(string name, string port, bool elevate)
        {
            string windows = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
            ProcessStartInfo run = new ProcessStartInfo(System.IO.Path.Combine(Environment.SystemDirectory, "rundll32.exe"), "printui.dll,PrintUIEntry /if /z /b \"" + name + "\" /f \"" + System.IO.Path.Combine(windows, "inf\\ntprint.inf") + "\" /r \"" + port + "\" /m \"Generic / Text Only\"");
            run.UseShellExecute = true;
            if (elevate) run.Verb = "runas";
            try
            {
                using (Process p = Process.Start(run))
                    if (p != null && !p.WaitForExit(120000)) return "preparo";
            }
            catch (Win32Exception e) { return e.NativeErrorCode == 1223 ? "recusado" : "preparo"; }
            for (int i = 0; i < 20; i++)
            {
                if (Queues().Exists(delegate(Queue q) { return q.Name == name; })) return null;
                Thread.Sleep(500);
            }
            return "preparo";
        }
    }

    static class Native
    {
        public static readonly IntPtr Invalid = new IntPtr(-1);

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public struct PrinterInfo2
        {
            public string ServerName, PrinterName, ShareName, PortName, DriverName, Comment, Location;
            public IntPtr DevMode;
            public string SepFile, PrintProcessor, Datatype, Parameters;
            public IntPtr SecurityDescriptor;
            public uint Attributes, Priority, DefaultPriority, StartTime, UntilTime, Status, Jobs, AveragePpm;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public class DocInfo
        {
            public string Name;
            public string Output;
            public string Type;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public struct JobInfo1
        {
            public uint JobId;
            public IntPtr PrinterName, MachineName, UserName, Document, Datatype, StatusText;
            public uint Status, Priority, Position, TotalPages, PagesPrinted;
            public long SubmittedA, SubmittedB;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct InterfaceData
        {
            public int Size;
            public Guid Class;
            public int Flags;
            public IntPtr Reserved;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct DeviceData
        {
            public int Size;
            public Guid Class;
            public int Instance;
            public IntPtr Reserved;
        }

        [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool EnumPrinters(int flags, string name, int level, IntPtr buf, int size, out int needed, out int count);
        [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool OpenPrinter(string name, out IntPtr h, IntPtr defaults);
        [DllImport("winspool.drv", SetLastError = true)] public static extern bool ClosePrinter(IntPtr h);
        [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool GetPrinterDriver(IntPtr h, string environment, int level, IntPtr buf, int size, out int needed);
        [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] public static extern int StartDocPrinter(IntPtr h, int level, [In] DocInfo doc);
        [DllImport("winspool.drv", SetLastError = true)] public static extern bool EndDocPrinter(IntPtr h);
        [DllImport("winspool.drv", SetLastError = true)] public static extern bool StartPagePrinter(IntPtr h);
        [DllImport("winspool.drv", SetLastError = true)] public static extern bool EndPagePrinter(IntPtr h);
        [DllImport("winspool.drv", SetLastError = true)] public static extern bool WritePrinter(IntPtr h, byte[] data, int size, out int wrote);
        [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool GetJob(IntPtr h, int job, int level, IntPtr buf, int size, out int needed);
        [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool SetJob(IntPtr h, int job, int level, IntPtr info, int command);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern IntPtr CreateFile(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template);
        [DllImport("kernel32.dll", SetLastError = true)] public static extern bool WriteFile(IntPtr h, IntPtr buf, int size, IntPtr wrote, IntPtr overlapped);
        [DllImport("kernel32.dll", SetLastError = true)] public static extern bool DeviceIoControl(IntPtr h, uint code, IntPtr input, int inputSize, IntPtr output, int outputSize, IntPtr got, IntPtr overlapped);
        [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetOverlappedResult(IntPtr h, IntPtr overlapped, out int went, bool wait);
        [DllImport("kernel32.dll", SetLastError = true)] public static extern bool CancelIoEx(IntPtr h, IntPtr overlapped);
        [DllImport("kernel32.dll", SetLastError = true)] public static extern bool CloseHandle(IntPtr h);
        [DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);

        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern IntPtr SetupDiGetClassDevs(ref Guid kind, IntPtr enumerator, IntPtr parent, int flags);
        [DllImport("setupapi.dll", SetLastError = true)] public static extern bool SetupDiEnumDeviceInterfaces(IntPtr set, IntPtr device, ref Guid kind, int index, ref InterfaceData face);
        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr set, ref InterfaceData face, IntPtr buf, int size, out int needed, IntPtr device);
        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr set, ref InterfaceData face, IntPtr buf, int size, out int needed, ref DeviceData device);
        [DllImport("setupapi.dll", SetLastError = true)] public static extern IntPtr SetupDiOpenDeviceInterfaceRegKey(IntPtr set, ref InterfaceData face, int reserved, int access);
        [DllImport("setupapi.dll", SetLastError = true)] public static extern bool SetupDiDestroyDeviceInfoList(IntPtr set);
        [DllImport("cfgmgr32.dll")] public static extern int CM_Get_Child(out int child, int device, int flags);
        [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] public static extern int CM_Get_Device_ID(int device, StringBuilder buf, int size, int flags);
    }

    // ------------------------------------------------------------------ o programa

    public class Settings : IComputer
    {
        const string Key = @"Software\Vitraa\Impressora";
        long awakeUntil;

        /// <summary>o painel avisa de tempos em tempos que está aberto: enquanto isso, o computador não dorme (a tela pode apagar)</summary>
        public void KeepAwake() { Interlocked.Exchange(ref awakeUntil, DateTime.UtcNow.AddMinutes(4).Ticks); }
        public void Tick() { if (DateTime.UtcNow.Ticks < Interlocked.Read(ref awakeUntil)) Native.SetThreadExecutionState(1); }

        public bool StartupOn() { return Read("Abrir") == "1"; }
        public void SetStartup(bool on, string path, string browser)
        {
            using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Key))
            {
                k.SetValue("Abrir", on ? "1" : "0");
                k.SetValue("Caminho", path);
                k.SetValue("Navegador", browser);
            }
        }
        public void Toggle(bool on)
        {
            using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Key)) k.SetValue("Abrir", on ? "1" : "0");
        }
        static string Read(string name)
        {
            using (RegistryKey k = Registry.CurrentUser.OpenSubKey(Key)) return k == null ? "" : (k.GetValue(name) as string) ?? "";
        }

        public void OpenPanel()
        {
            string path = Read("Caminho");
            string url = Program.Site + (Regex.IsMatch(path, @"^/(painel/pedidos|equipe/[a-z0-9-]{1,80})\z") ? path : "/painel/pedidos");
            string browser = Read("Navegador");
            // no mesmo navegador em que a loja entrou na conta, numa janela só dele
            if (browser == "chrome.exe" || browser == "msedge.exe")
                try { Process.Start(new ProcessStartInfo(browser, "--app=" + url) { UseShellExecute = true }); return; }
                catch (Win32Exception) { }
            try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
            catch (Win32Exception) { }
        }
    }

    public static class Program
    {
        public const string Site = "https://vitraa.com.br";
        const string Title = "Vitraa Impressora";
        const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\VitraaImpressora";

        static string Folder { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Title); } }
        static string Exe { get { return Path.Combine(Folder, "VitraaImpressora.exe"); } }
        static string Icon { get { return Path.Combine(Folder, "vitraa.ico"); } }
        static string Menu { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), Title + ".lnk"); } }

        static EventWaitHandle Signal(string name) { return new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\VitraaImpressora" + name); }

        [STAThread]
        public static int Main(string[] args)
        {
            string what = args.Length > 0 ? args[0] : "";
            if (what == "--instalar") return Install();
            if (what == "--desinstalar") return Uninstall(args.Length > 1 && args[1] == "--quieto");
            return Run(what);
        }

        // ---------------- instalar e tirar

        static int Install()
        {
            try
            {
                Quit();
                Directory.CreateDirectory(Folder);
                Copy(Assembly.GetExecutingAssembly().Location, Exe);
                using (Bitmap b = Art.Draw(256)) File.WriteAllBytes(Icon, Art.Ico(b));
                using (RegistryKey k = Registry.CurrentUser.CreateSubKey(RunKey)) k.SetValue(Title, "\"" + Exe + "\" --ligou");
                using (RegistryKey k = Registry.CurrentUser.CreateSubKey(UninstallKey))
                {
                    k.SetValue("DisplayName", Title);
                    k.SetValue("DisplayVersion", Server.Version + ".0");
                    k.SetValue("Publisher", "Vitraa");
                    k.SetValue("DisplayIcon", Icon);
                    k.SetValue("InstallLocation", Folder);
                    k.SetValue("URLInfoAbout", Site);
                    k.SetValue("UninstallString", "\"" + Exe + "\" --desinstalar");
                    k.SetValue("QuietUninstallString", "\"" + Exe + "\" --desinstalar --quieto");
                    k.SetValue("NoModify", 1);
                    k.SetValue("NoRepair", 1);
                }
                Shortcut();
                using (EventWaitHandle ready = Signal("Pronto"))
                {
                    ready.Reset();
                    // pelo Windows, e não direto: assim ele não fica segurando nada da janela que instalou
                    Process.Start(new ProcessStartInfo(Exe, "--instalou") { UseShellExecute = true, WorkingDirectory = Folder });
                    return ready.WaitOne(15000) ? 0 : 1;
                }
            }
            catch (Exception e)
            {
                try { File.WriteAllText(Path.Combine(Folder, "instalacao.txt"), e.Message); }
                catch (Exception) { }
                return 1;
            }
        }

        /// <summary>no menu Iniciar, para a loja abrir de novo se fechar. Sem ele o programa funciona igual</summary>
        static void Shortcut()
        {
            try
            {
                object shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
                object link = shell.GetType().InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { Menu });
                foreach (string[] p in new[] { new[] { "TargetPath", Exe }, new[] { "WorkingDirectory", Folder }, new[] { "IconLocation", Icon }, new[] { "Description", "Pedidos do Vitraa na impressora" } })
                    link.GetType().InvokeMember(p[0], BindingFlags.SetProperty, null, link, new object[] { p[1] });
                link.GetType().InvokeMember("Save", BindingFlags.InvokeMethod, null, link, null);
            }
            catch (Exception) { }
        }

        /// <summary>fecha o que estiver aberto e espera</summary>
        static void Quit()
        {
            using (Mutex one = new Mutex(false, @"Local\VitraaImpressora"))
            using (EventWaitHandle quit = Signal("Fechar"))
                for (int i = 0; i < 20; i++)
                {
                    bool free;
                    try { free = one.WaitOne(0); }
                    catch (AbandonedMutexException) { free = true; }
                    if (free) { one.ReleaseMutex(); quit.Reset(); return; }
                    quit.Set();
                    Thread.Sleep(500);
                }
        }

        static void Copy(string from, string to)
        {
            for (int i = 0; ; i++)
                try { File.Copy(from, to, true); return; }
                catch (IOException) { if (i > 10) throw; Thread.Sleep(500); }
        }

        static int Uninstall(bool quiet)
        {
            if (!quiet && MessageBox.Show("Os pedidos deixam de sair sozinhos neste computador. Tirar o Vitraa Impressora?", Title, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return 1;
            Quit();
            using (RegistryKey k = Registry.CurrentUser.CreateSubKey(RunKey)) k.DeleteValue(Title, false);
            Registry.CurrentUser.DeleteSubKeyTree(UninstallKey, false);
            Registry.CurrentUser.DeleteSubKeyTree(@"Software\Vitraa\Impressora", false);
            try { File.Delete(Menu); }
            catch (IOException) { }
            // o programa aberto não consegue apagar o próprio arquivo: o Windows apaga em seguida. Só estes três, e a pasta se ficou vazia
            string cmd = "/d /c ping -n 3 127.0.0.1 >nul & del /f /q \"" + Exe + "\" \"" + Icon + "\" \"" + Path.Combine(Folder, "instalacao.txt") + "\" & rd \"" + Folder + "\"";
            Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"), cmd) { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Path.GetTempPath() });
            return 0;
        }

        // ---------------- ao lado do relógio

        static int Run(string how)
        {
            using (Mutex one = new Mutex(false, @"Local\VitraaImpressora"))
            using (EventWaitHandle quit = Signal("Fechar"))
            using (EventWaitHandle ready = Signal("Pronto"))
            {
                bool free;
                try { free = one.WaitOne(0); }
                catch (AbandonedMutexException) { free = true; }
                Settings settings = new Settings();
                if (!free)
                {
                    // clicaram de novo no programa: mostra o painel
                    if (how == "") settings.OpenPanel();
                    return 0;
                }
                try
                {
                    Server server = new Server(Site, new WindowsPrinters(), settings);
                    if (!server.Start(Server.Ports)) return 1;
                    ready.Set();
                    Application.EnableVisualStyles();
                    using (Tray tray = new Tray(settings))
                    {
                        RegisteredWaitHandle wait = ThreadPool.RegisterWaitForSingleObject(quit, delegate { tray.Close(); }, null, -1, true);
                        if (how == "" || how == "--ligou" && settings.StartupOn()) OpenWhenOnline(settings);
                        if (how == "--instalou") tray.Say("Instalado. Volte para o Vitraa no navegador e toque em Continuar.");
                        Application.Run(tray);
                        wait.Unregister(null);
                    }
                    server.Stop();
                    return 0;
                }
                finally { one.ReleaseMutex(); }
            }
        }

        /// <summary>o computador acabou de ligar: a internet costuma chegar alguns segundos depois</summary>
        static void OpenWhenOnline(Settings settings)
        {
            Thread t = new Thread(delegate()
            {
                for (int i = 0; i < 30; i++)
                {
                    try { if (Dns.GetHostAddresses(new Uri(Site).Host).Length > 0) break; }
                    catch (SocketException) { }
                    Thread.Sleep(2000);
                }
                settings.OpenPanel();
            });
            t.IsBackground = true;
            t.Start();
        }

        class Tray : ApplicationContext
        {
            readonly NotifyIcon icon = new NotifyIcon();
            readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
            readonly Control ui = new Control();
            readonly Bitmap art = Art.Draw(32);

            public Tray(Settings settings)
            {
                ui.CreateControl();
                IntPtr force = ui.Handle;
                ContextMenuStrip menu = new ContextMenuStrip();
                menu.Items.Add("Abrir os pedidos", null, delegate { settings.OpenPanel(); });
                ToolStripMenuItem start = new ToolStripMenuItem("Abrir os pedidos ao ligar o computador");
                start.Click += delegate { settings.Toggle(!settings.StartupOn()); };
                menu.Items.Add(start);
                menu.Items.Add(new ToolStripSeparator());
                menu.Items.Add("Desinstalar", null, delegate { Process.Start(new ProcessStartInfo(Exe, "--desinstalar") { UseShellExecute = true }); });
                menu.Items.Add("Fechar (os pedidos param de sair)", null, delegate { ExitThread(); });
                menu.Opening += delegate { start.Checked = settings.StartupOn(); };
                icon.Icon = System.Drawing.Icon.FromHandle(art.GetHicon());
                icon.Text = Title;
                icon.ContextMenuStrip = menu;
                icon.DoubleClick += delegate { settings.OpenPanel(); };
                icon.Visible = true;
                timer.Interval = 30000;
                timer.Tick += delegate { settings.Tick(); };
                timer.Start();
            }

            public void Say(string text) { icon.ShowBalloonTip(8000, Title, text, ToolTipIcon.None); }
            public void Close() { ui.BeginInvoke(new MethodInvoker(ExitThread)); }

            protected override void ExitThreadCore()
            {
                timer.Stop();
                icon.Visible = false;
                icon.Dispose();
                base.ExitThreadCore();
            }
        }
    }

    /// <summary>O ícone é desenhado aqui: o arquivo de instalação é um só, de texto</summary>
    static class Art
    {
        public static Bitmap Draw(int size)
        {
            Bitmap b = new Bitmap(size, size, PixelFormat.Format32bppArgb);
            using (Graphics g = Graphics.FromImage(b))
            using (GraphicsPath box = new GraphicsPath())
            using (Brush fill = new SolidBrush(Color.FromArgb(0xEB, 0x3B, 0x25)))
            using (Pen pen = new Pen(Color.White, size * 0.13f))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                float r = size * 0.46f, w = size - 1;
                box.AddArc(0, 0, r, r, 180, 90);
                box.AddArc(w - r, 0, r, r, 270, 90);
                box.AddArc(w - r, w - r, r, r, 0, 90);
                box.AddArc(0, w - r, r, r, 90, 90);
                box.CloseFigure();
                g.FillPath(fill, box);
                pen.LineJoin = LineJoin.Round;
                pen.StartCap = pen.EndCap = LineCap.Round;
                g.DrawLines(pen, new[] { new PointF(size * 0.28f, size * 0.3f), new PointF(size * 0.5f, size * 0.7f), new PointF(size * 0.72f, size * 0.3f) });
            }
            return b;
        }

        /// <summary>um .ico com a imagem em PNG dentro</summary>
        public static byte[] Ico(Bitmap b)
        {
            using (MemoryStream png = new MemoryStream())
            using (MemoryStream ico = new MemoryStream())
            {
                b.Save(png, ImageFormat.Png);
                BinaryWriter w = new BinaryWriter(ico);
                w.Write((short)0); w.Write((short)1); w.Write((short)1);
                w.Write((byte)0); w.Write((byte)0); w.Write((byte)0); w.Write((byte)0);
                w.Write((short)1); w.Write((short)32); w.Write((int)png.Length); w.Write(22);
                w.Write(png.ToArray());
                w.Flush();
                return ico.ToArray();
            }
        }
    }
}
