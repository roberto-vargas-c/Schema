using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace SchemaRhino.Core
{
    /// <summary>
    /// Connecting Rhino to a Schema account. The plug-in listens on this computer's loopback address, opens Schema's
    /// "Connect Rhino to your Schema account?" page in the browser, and Schema sends the browser back here with a
    /// one-time code. The code is only worth something together with a secret that never left this process (PKCE).
    /// </summary>
    public sealed class SignIn : IDisposable
    {
        public const string CallbackPath = "/schema/callback";

        readonly TcpListener listener;
        readonly string state;

        public string RedirectUri { get; }
        /// <summary>The secret behind the challenge, sent with the code when it is traded for a token.</summary>
        public string Verifier { get; }
        /// <summary>The page to open in the person's browser.</summary>
        public string AuthorizeUrl { get; }

        SignIn(string server, TcpListener listener)
        {
            this.listener = listener;
            var port = ((IPEndPoint)listener.LocalEndpoint).Port;
            RedirectUri = "http://127.0.0.1:" + port + CallbackPath;
            Verifier = Random(48);
            state = Random(24);
            AuthorizeUrl = server.TrimEnd('/') + "/connect/rhino?redirect_uri=" + Uri.EscapeDataString(RedirectUri)
                + "&state=" + Uri.EscapeDataString(state) + "&code_challenge=" + Challenge(Verifier);
        }

        /// <summary>Starts listening on a free port of this computer.</summary>
        public static SignIn Start(string server)
        {
            var listener = new TcpListener(IPAddress.Loopback, 0);
            listener.Start();
            return new SignIn(server, listener);
        }

        public static string Challenge(string verifier)
        {
            using (var sha = SHA256.Create()) return Base64Url(sha.ComputeHash(Encoding.ASCII.GetBytes(verifier)));
        }

        static string Random(int bytes)
        {
            var b = new byte[bytes];
            using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(b);
            return Base64Url(b);
        }

        static string Base64Url(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');

        /// <summary>
        /// Waits for the browser to come back and gives the code. Throws SchemaException when the person said no, and
        /// OperationCanceledException when the wait is cancelled.
        /// </summary>
        public async Task<string> WaitForCodeAsync(CancellationToken cancel)
        {
            using (cancel.Register(() => { try { listener.Stop(); } catch { } }))
            {
                while (true)
                {
                    TcpClient client;
                    try { client = await listener.AcceptTcpClientAsync().ConfigureAwait(false); }
                    catch when (cancel.IsCancellationRequested) { throw new OperationCanceledException(cancel); }
                    using (client)
                    {
                        string target;
                        try { target = await ReadTargetAsync(client).ConfigureAwait(false); }
                        catch { continue; }
                        var query = Callback(target);
                        if (query == null || Param(query, "state") != state)
                        {
                            // a favicon, or something that isn't Schema's answer: keep waiting
                            await AnswerAsync(client, "404 Not Found", "Nothing here.").ConfigureAwait(false);
                            continue;
                        }
                        var code = Param(query, "code");
                        if (string.IsNullOrEmpty(code))
                        {
                            await AnswerAsync(client, "200 OK", "Rhino was not connected. You can close this tab.").ConfigureAwait(false);
                            throw new SchemaException("Rhino was not connected: you chose Cancel in the browser.", 0);
                        }
                        await AnswerAsync(client, "200 OK", "Rhino is connected to Schema. You can close this tab and go back to Rhino.").ConfigureAwait(false);
                        return code;
                    }
                }
            }
        }

        /// <summary>The path and query of the request ("/schema/callback?code=…").</summary>
        static async Task<string> ReadTargetAsync(TcpClient client)
        {
            client.ReceiveTimeout = 5000;
            var stream = client.GetStream();
            var buffer = new byte[8192];
            var n = 0;
            while (n < buffer.Length)
            {
                var read = await stream.ReadAsync(buffer, n, buffer.Length - n).ConfigureAwait(false);
                if (read <= 0) break;
                n += read;
                if (Encoding.ASCII.GetString(buffer, 0, n).Contains("\r\n")) break;
            }
            var line = new StringReader(Encoding.ASCII.GetString(buffer, 0, n)).ReadLine() ?? "";
            var parts = line.Split(' ');
            if (parts.Length < 2 || parts[0] != "GET") throw new IOException("Not a GET request");
            return parts[1];
        }

        /// <summary>The query of a request to the callback path; null for any other path.</summary>
        static string Callback(string target)
        {
            var q = target.IndexOf('?');
            var path = q < 0 ? target : target.Substring(0, q);
            return path == CallbackPath ? (q < 0 ? "" : target.Substring(q + 1)) : null;
        }

        public static string Param(string query, string name)
        {
            foreach (var pair in query.Split('&'))
            {
                var eq = pair.IndexOf('=');
                if (eq > 0 && pair.Substring(0, eq) == name) return Uri.UnescapeDataString(pair.Substring(eq + 1).Replace('+', ' '));
            }
            return "";
        }

        static async Task AnswerAsync(TcpClient client, string status, string message)
        {
            var body = Encoding.UTF8.GetBytes("<!doctype html><meta charset=\"utf-8\"><title>Schema for Rhino</title>"
                + "<body style=\"font:16px system-ui,sans-serif;margin:15vh auto;max-width:28em;text-align:center;color:#0f172a\"><p>"
                + WebUtility.HtmlEncode(message) + "</p></body>");
            var head = Encoding.ASCII.GetBytes("HTTP/1.1 " + status + "\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: " + body.Length
                + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n");
            try
            {
                var stream = client.GetStream();
                await stream.WriteAsync(head, 0, head.Length).ConfigureAwait(false);
                await stream.WriteAsync(body, 0, body.Length).ConfigureAwait(false);
                await stream.FlushAsync().ConfigureAwait(false);
            }
            catch { /* the browser went away */ }
        }

        public void Dispose()
        {
            try { listener.Stop(); } catch { }
        }
    }
}
