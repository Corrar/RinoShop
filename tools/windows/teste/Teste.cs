using System;
using System.Collections.Generic;
using System.IO;
using System.Threading;

namespace Vitraa
{
    /// <summary>O mesmo servidor do programa, com impressoras de mentira: o que sairia no papel vai para arquivos numa pasta</summary>
    public static class Teste
    {
        class Fake : IPrinters, IComputer
        {
            readonly string dir;
            int count;
            public Fake(string dir) { this.dir = dir; }
            string Read(string f) { f = Path.Combine(dir, f); return File.Exists(f) ? File.ReadAllText(f).Trim() : ""; }
            void Note(string line) { lock (this) File.AppendAllText(Path.Combine(dir, "feito.txt"), line + "\n"); }

            public List<Device> List()
            {
                List<Device> all = new List<Device>();
                foreach (string line in Read("impressoras.txt").Split('\n'))
                {
                    string[] f = line.TrimEnd('\r').Split('|');
                    if (f.Length == 5) all.Add(new Device { Id = f[0], Name = f[1], Queue = f[2] == "" ? null : f[2], Path = f[0].StartsWith("usb:") ? "x" : null, Kind = f[3], On = f[4] == "1" });
                }
                return all;
            }

            public Result Print(Device d, byte[] data, bool check)
            {
                Note("imprimir " + d.Id + " " + data.Length + " " + check);
                int n = Interlocked.Increment(ref count);
                string[] how = Read("resultado.txt").Split(' ');
                if (how[0] == "demora") Thread.Sleep(700);
                if (how[0] == "erro") return Result.Fail(how[1], how[2] == "1");
                File.WriteAllBytes(Path.Combine(dir, "papel-" + n + ".bin"), data);
                return new Result { Queued = how[0] == "fila", Talks = check };
            }

            public string Prepare(Device d) { Note("preparar " + d.Id); return Read("preparo.txt") == "" ? null : Read("preparo.txt"); }
            public void KeepAwake() { Note("acordado"); }
            public void SetStartup(bool on, string path, string browser) { Note("abrir " + on + " " + path + " " + browser); }
            public bool StartupOn() { return Read("abrir.txt") == "1"; }
            public bool StartupChosen() { return Read("abrir.txt") != ""; }
            public int Waiting() { int n; return int.TryParse(Read("esperando.txt"), out n) ? n : 0; }
            public string Recall(string name) { return Read("guardado-" + name + ".txt"); }
            public void Remember(string name, string value) { File.WriteAllText(Path.Combine(dir, "guardado-" + name + ".txt"), value); }
        }

        public static int Main(string[] args)
        {
            if (args[0] == "--nomes")
            {
                string line;
                while ((line = Console.In.ReadLine()) != null)
                {
                    string[] f = line.Split('|');
                    Console.Out.WriteLine(f[0] == "virtual" ? Names.Virtual(f[1], f[2], f[3]).ToString() : f[0] == "id" ? WindowsPrinters.UsbId(f[1]) : f[0] == "aparelho" ? Names.FromDevice(f[1]) : Names.Kind(f[1], f[2]));
                }
                return 0;
            }
            if (args[0] == "--resto")
            {
                Console.WriteLine(BitConverter.ToString(Commands.Rest(Convert.FromBase64String(Console.In.ReadLine()), int.Parse(args[1]), 0)).Replace("-", "").ToLowerInvariant());
                return 0;
            }
            if (args[0] == "--fila") { Console.WriteLine(WindowsPrinters.CreateQueue(args[1], args[2], false) ?? "ok"); return 0; }
            // escreve direto num caminho, como faz com o cabo USB (no teste é um cano do Windows). Uma linha por envio
            if (args[0] == "--cabo")
            {
                WindowsPrinters real = new WindowsPrinters();
                for (int i = 2; i < args.Length; i++)
                {
                    Result r = real.Print(new Device { Id = "usb:x", Path = args[1], On = true }, File.ReadAllBytes(args[i]), false);
                    Console.WriteLine((r.Error ?? "ok") + " " + r.Partial);
                }
                return 0;
            }
            Fake fake = new Fake(args[0]);
            List<int> ports = new List<int>();
            for (int i = 2; i < args.Length; i++) ports.Add(int.Parse(args[i]));
            Server server = new Server(args[1], fake, fake);
            if (!server.Start(ports.ToArray())) { Console.WriteLine("sem porta"); return 1; }
            Console.WriteLine("porta " + server.Port);
            Console.In.ReadLine();
            server.Stop();
            return 0;
        }
    }
}
