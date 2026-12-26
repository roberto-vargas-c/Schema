using System;
using System.Collections.Generic;
using System.Globalization;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace SchemaRhino.Core
{
    /// <summary>Something Schema refused or couldn't do, in words that can be shown as they are.</summary>
    public sealed class SchemaException : Exception
    {
        /// <summary>The HTTP status, or 0 when Schema wasn't reached.</summary>
        public int Status { get; }
        /// <summary>True when the token no longer works and the person has to connect again.</summary>
        public bool SignedOut => Status == 401;
        public SchemaException(string message, int status) : base(message) { Status = status; }
    }

    public sealed class BoardRef
    {
        public string Id = "", Title = "", Url = "";
        public override string ToString() => Title;
    }

    public sealed class WorkspaceRef
    {
        public string Id = "", Name = "";
        public List<BoardRef> Boards = new List<BoardRef>();
        public override string ToString() => Name;
    }

    public sealed class Account
    {
        public string Name = "", Email = "";
        public List<WorkspaceRef> Workspaces = new List<WorkspaceRef>();
    }

    public sealed class SendResult
    {
        public string Url = "", Item = "";
        /// <summary>True when an item sent before was brought up to date instead of a new one added.</summary>
        public bool Updated;
    }

    public sealed class ModelUpload
    {
        public byte[] File = new byte[0];
        public string Name = "", Key = "", Doc = "";
        /// <summary>A PNG of the model as the viewport showed it; may be null.</summary>
        public byte[] Poster;
        /// <summary>The camera, as Schema's viewer keeps views (JSON); may be null.</summary>
        public string ViewJson;
        public List<string> Layers = new List<string>();
    }

    public sealed class ViewUpload
    {
        public byte[] Picture = new byte[0];
        public string Name = "", Key = "", Doc = "";
        /// <summary>With either, the picture gets an AI image node on the board holding these words and this look.</summary>
        public string Prompt = "", Style = "";
        /// <summary>Set when the picture is itself an AI render made from these words.</summary>
        public string MadePrompt = "", MadeStyle = "";
    }

    public sealed class RenderStyle
    {
        public string Id = "", Name = "";
        public override string ToString() => Name;
    }

    public sealed class RenderInfo
    {
        public bool Enabled;
        /// <summary>Pictures left today; null when the person renders on their own Magnific account.</summary>
        public int? Left;
        public List<RenderStyle> Styles = new List<RenderStyle>();
    }

    public sealed class BoardMaterial
    {
        public string Id = "", Code = "", Name = "", Finish = "", Supplier = "", Color = "#cccccc", Picture = "", RhinoKey = "";
        public double? Cost;
    }

    public sealed class MaterialUpload
    {
        public string Key = "", Name = "", Color = "#cccccc", Finish = "";
        /// <summary>The material's texture as PNG or JPEG; may be null.</summary>
        public byte[] Texture;
    }

    public sealed class MaterialsResult
    {
        public string Url = "";
        public int Added, Updated;
    }

    /// <summary>Talks to a Schema server as the person who connected Rhino (see src/app/api/apps in this repository).</summary>
    public sealed class SchemaClient
    {
        public const string DefaultServer = "https://schematrace.app";

        readonly HttpClient http;
        /// <summary>For pictures: carries no token.</summary>
        readonly HttpClient plain;
        readonly string server;

        public SchemaClient(string server, string token, HttpMessageHandler handler = null)
        {
            this.server = NormalizeServer(server);
            http = handler == null ? new HttpClient() : new HttpClient(handler);
            plain = handler == null ? new HttpClient() : new HttpClient(handler);
            plain.Timeout = TimeSpan.FromMinutes(2);
            http.Timeout = TimeSpan.FromMinutes(10);
            http.DefaultRequestHeaders.UserAgent.ParseAdd("SchemaRhino/1.0");
            if (!string.IsNullOrEmpty(token)) http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }

        /// <summary>
        /// A server address as typed, tidied: https unless it is this computer (a Schema in development).
        /// Throws SchemaException for anything that isn't an address.
        /// </summary>
        public static string NormalizeServer(string text)
        {
            var s = (text ?? "").Trim().TrimEnd('/');
            if (s.Length == 0) return DefaultServer;
            if (!s.Contains("://")) s = "https://" + s;
            if (!Uri.TryCreate(s, UriKind.Absolute, out var u) || u.Host.Length == 0 || !string.IsNullOrEmpty(u.UserInfo))
                throw new SchemaException("“" + text + "” isn't a Schema address. It looks like " + DefaultServer + ".", 0);
            var local = u.Host == "localhost" || u.Host == "127.0.0.1";
            if (u.Scheme != "https" && !(local && u.Scheme == "http"))
                throw new SchemaException("Schema is reached over https. Write the address as https://…", 0);
            return u.GetLeftPart(UriPartial.Authority);
        }

        public string Server => server;
        public string BoardUrl(string boardId) => server + "/board/" + Uri.EscapeDataString(boardId);
        string Api(string path) => server + "/api/apps/" + path;
        string Board(string boardId, string what) => Api("boards/" + Uri.EscapeDataString(boardId) + "/" + what);

        /// <summary>Trades the one-time code from the browser for a token. Gives the token and the person's name.</summary>
        public static async Task<KeyValuePair<string, string>> ExchangeAsync(string server, string code, string redirectUri, string verifier, CancellationToken cancel, HttpMessageHandler handler = null)
        {
            var client = new SchemaClient(server, null, handler);
            var body = Json.Write(new Dictionary<string, object> { ["code"] = code, ["redirect_uri"] = redirectUri, ["code_verifier"] = verifier });
            var json = await client.SendAsync(HttpMethod.Post, client.Api("token"), new StringContent(body, Encoding.UTF8, "application/json"), cancel).ConfigureAwait(false);
            var token = Json.Str(json, "token");
            if (token.Length == 0) throw new SchemaException("Schema didn't answer with a token.", 0);
            return new KeyValuePair<string, string>(token, Json.Str(Json.Obj(json, "user"), "name"));
        }

        /// <summary>The person, their workspaces and the boards they can edit (newest first).</summary>
        public async Task<Account> AccountAsync(CancellationToken cancel)
        {
            var json = await SendAsync(HttpMethod.Get, Api("boards"), null, cancel).ConfigureAwait(false);
            var user = Json.Obj(json, "user");
            var account = new Account { Name = Json.Str(user, "name"), Email = Json.Str(user, "email") };
            foreach (var w in Json.List(json, "workspaces"))
            {
                var ws = new WorkspaceRef { Id = Json.Str(w, "id"), Name = Json.Str(w, "name") };
                foreach (var b in Json.List(w, "boards")) ws.Boards.Add(new BoardRef { Id = Json.Str(b, "id"), Title = Json.Str(b, "title"), Url = Json.Str(b, "url") });
                account.Workspaces.Add(ws);
            }
            return account;
        }

        public async Task<BoardRef> CreateBoardAsync(string workspaceId, string title, CancellationToken cancel)
        {
            var body = Json.Write(new Dictionary<string, object> { ["workspaceId"] = workspaceId, ["title"] = title });
            var json = await SendAsync(HttpMethod.Post, Api("boards"), new StringContent(body, Encoding.UTF8, "application/json"), cancel).ConfigureAwait(false);
            return new BoardRef { Id = Json.Str(json, "id"), Title = Json.Str(json, "title"), Url = Json.Str(json, "url") };
        }

        public async Task<SendResult> SendModelAsync(string boardId, ModelUpload m, CancellationToken cancel)
        {
            var form = new MultipartFormDataContent();
            AddFile(form, "file", m.File, FileName(m.Name, ".3dm"), "model/x-3dm");
            AddText(form, "name", m.Name);
            AddText(form, "key", m.Key);
            AddText(form, "doc", m.Doc);
            if (m.Poster != null && m.Poster.Length > 0) AddFile(form, "poster", m.Poster, "poster.png", "image/png");
            AddText(form, "view", m.ViewJson);
            if (m.Layers.Count > 0) AddText(form, "layers", Json.Write(m.Layers));
            return Result(await SendAsync(HttpMethod.Post, Board(boardId, "models"), form, cancel).ConfigureAwait(false));
        }

        public async Task<SendResult> SendViewAsync(string boardId, ViewUpload v, CancellationToken cancel)
        {
            var form = new MultipartFormDataContent();
            AddFile(form, "file", v.Picture, FileName(v.Name, ".png"), PictureType(v.Picture));
            AddText(form, "name", v.Name);
            AddText(form, "key", v.Key);
            AddText(form, "doc", v.Doc);
            AddText(form, "prompt", v.Prompt);
            AddText(form, "style", v.Style);
            AddText(form, "made", v.MadePrompt);
            AddText(form, "madeStyle", v.MadeStyle);
            return Result(await SendAsync(HttpMethod.Post, Board(boardId, "views"), form, cancel).ConfigureAwait(false));
        }

        public async Task<RenderInfo> RenderInfoAsync(string boardId, CancellationToken cancel)
        {
            var json = await SendAsync(HttpMethod.Get, Board(boardId, "render"), null, cancel).ConfigureAwait(false);
            var left = Json.Num(json, "left");
            var info = new RenderInfo { Enabled = Json.Bool(json, "enabled"), Left = left.HasValue ? (int)left.Value : (int?)null };
            foreach (var s in Json.List(json, "styles")) info.Styles.Add(new RenderStyle { Id = Json.Str(s, "id"), Name = Json.Str(s, "name") });
            return info;
        }

        /// <summary>
        /// An AI render of a viewport picture. `fidelity` is "exact", "balanced" or "free"; `aspect` the picture's shape
        /// ("16:9"). Gives the pictures made (PNG, JPEG or WebP bytes).
        /// </summary>
        public async Task<List<byte[]>> RenderAsync(string boardId, byte[] picture, string prompt, string style, string fidelity, string aspect, CancellationToken cancel)
        {
            var form = new MultipartFormDataContent();
            AddText(form, "action", "render");
            AddFile(form, "image", picture, "view.png", PictureType(picture));
            AddText(form, "prompt", prompt);
            AddText(form, "style", style);
            AddText(form, "fidelity", fidelity);
            AddText(form, "aspect", aspect);
            AddText(form, "count", "1");
            var json = await SendAsync(HttpMethod.Post, Board(boardId, "render"), form, cancel).ConfigureAwait(false);
            var pictures = new List<byte[]>();
            foreach (var x in Json.List(json, "images"))
            {
                var bytes = x is string uri ? await PictureBytesAsync(uri, cancel).ConfigureAwait(false) : null;
                if (bytes != null) pictures.Add(bytes);
            }
            if (pictures.Count == 0) throw new SchemaException("The render service didn't send a picture back.", 0);
            return pictures;
        }

        /// <summary>A picture given as a data URI, or as an address to fetch it from.</summary>
        async Task<byte[]> PictureBytesAsync(string uri, CancellationToken cancel)
        {
            var bytes = DataUri(uri);
            if (bytes != null) return bytes;
            return IsOwn(uri) ? await DownloadAsync(uri, cancel).ConfigureAwait(false) : null;
        }

        /// <summary>The bytes of a base64 data URI; null for anything else.</summary>
        public static byte[] DataUri(string uri)
        {
            if (uri == null || !uri.StartsWith("data:", StringComparison.Ordinal)) return null;
            var comma = uri.IndexOf(',');
            if (comma < 0 || !uri.Substring(0, comma).EndsWith(";base64", StringComparison.Ordinal)) return null;
            try { return Convert.FromBase64String(uri.Substring(comma + 1)); } catch (FormatException) { return null; }
        }

        /// <summary>The material swatches on a board.</summary>
        public async Task<List<BoardMaterial>> MaterialsAsync(string boardId, CancellationToken cancel)
        {
            var json = await SendAsync(HttpMethod.Get, Board(boardId, "materials"), null, cancel).ConfigureAwait(false);
            var list = new List<BoardMaterial>();
            foreach (var m in Json.List(json, "materials"))
            {
                var color = Json.Str(m, "color");
                list.Add(new BoardMaterial
                {
                    Id = Json.Str(m, "id"), Code = Json.Str(m, "code"), Name = Json.Str(m, "name"), Finish = Json.Str(m, "finish"), Supplier = Json.Str(m, "supplier"),
                    Color = Hex.TryParse(color, out _, out _, out _) ? color : "#cccccc", Picture = Json.Str(m, "picture"), RhinoKey = Json.Str(m, "rhinoKey"), Cost = Json.Num(m, "cost"),
                });
            }
            return list;
        }

        public async Task<MaterialsResult> SendMaterialsAsync(string boardId, IList<MaterialUpload> materials, string title, string doc, CancellationToken cancel)
        {
            var list = new List<object>();
            var form = new MultipartFormDataContent();
            foreach (var m in materials)
            {
                var o = new Dictionary<string, object> { ["key"] = m.Key, ["name"] = m.Name, ["color"] = m.Color };
                if (!string.IsNullOrEmpty(m.Finish)) o["finish"] = m.Finish;
                list.Add(o);
                if (m.Texture != null && m.Texture.Length > 0) AddFile(form, "texture:" + m.Key, m.Texture, "texture", PictureType(m.Texture));
            }
            AddText(form, "materials", Json.Write(list));
            AddText(form, "title", title);
            AddText(form, "doc", doc);
            var json = await SendAsync(HttpMethod.Post, Board(boardId, "materials"), form, cancel).ConfigureAwait(false);
            return new MaterialsResult { Url = Json.Str(json, "url"), Added = (int)(Json.Num(json, "added") ?? 0), Updated = (int)(Json.Num(json, "updated") ?? 0) };
        }

        /// <summary>
        /// Fetches a picture a board shows. Only from Schema itself: a swatch that shows a picture kept somewhere else
        /// is left alone, so a board can't make Rhino call other addresses. Such pictures are shown to anyone who has
        /// their address, so the token isn't sent.
        /// </summary>
        public async Task<byte[]> DownloadAsync(string url, CancellationToken cancel)
        {
            if (!IsOwn(url)) throw new SchemaException("That picture isn't kept on Schema, so it wasn't fetched.", 0);
            using (var req = new HttpRequestMessage(HttpMethod.Get, url))
            using (var res = await plain.SendAsync(req, cancel).ConfigureAwait(false))
            {
                if (!res.IsSuccessStatusCode) throw new SchemaException("The picture couldn't be fetched (" + (int)res.StatusCode + ").", (int)res.StatusCode);
                return await res.Content.ReadAsByteArrayAsync().ConfigureAwait(false);
            }
        }

        /// <summary>True for an address on this Schema server.</summary>
        public bool IsOwn(string url) => url != null && url.StartsWith(server + "/", StringComparison.Ordinal);

        static SendResult Result(object json) => new SendResult { Url = Json.Str(json, "url"), Item = Json.Str(json, "item"), Updated = Json.Bool(json, "updated") };

        static void AddText(MultipartFormDataContent form, string name, string value)
        {
            if (string.IsNullOrEmpty(value)) return;
            var part = new StringContent(value, Encoding.UTF8);
            part.Headers.ContentDisposition = new ContentDispositionHeaderValue("form-data") { Name = Quote(name) };
            form.Add(part);
        }

        static void AddFile(MultipartFormDataContent form, string name, byte[] bytes, string fileName, string type)
        {
            var part = new ByteArrayContent(bytes);
            part.Headers.ContentType = new MediaTypeHeaderValue(type);
            // The name goes as plain ASCII: what the item is called travels in a text field, in full.
            part.Headers.ContentDisposition = new ContentDispositionHeaderValue("form-data") { Name = Quote(name), FileName = Quote(fileName) };
            form.Add(part);
        }

        static string Quote(string s) => "\"" + s.Replace("\\", "").Replace("\"", "") + "\"";

        static string FileName(string name, string ext)
        {
            var sb = new StringBuilder();
            foreach (var c in name ?? "") sb.Append(c < 128 && (char.IsLetterOrDigit(c) || c == '-' || c == '_' || c == ' ' || c == '.') ? c : '_');
            var s = sb.ToString().Trim();
            if (s.Length == 0) s = "rhino";
            return s.EndsWith(ext, StringComparison.OrdinalIgnoreCase) ? s : s + ext;
        }

        /// <summary>"image/png", "image/jpeg" or "image/webp", from how the bytes begin.</summary>
        public static string PictureType(byte[] b)
        {
            if (b != null && b.Length > 3 && b[0] == 0xff && b[1] == 0xd8) return "image/jpeg";
            if (b != null && b.Length > 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "image/webp";
            return "image/png";
        }

        async Task<object> SendAsync(HttpMethod method, string url, HttpContent content, CancellationToken cancel)
        {
            HttpResponseMessage res;
            try
            {
                using (var req = new HttpRequestMessage(method, url) { Content = content })
                    res = await http.SendAsync(req, cancel).ConfigureAwait(false);
            }
            catch (HttpRequestException e)
            {
                throw new SchemaException("Schema at " + server + " couldn't be reached: " + (e.InnerException?.Message ?? e.Message), 0);
            }
            catch (TaskCanceledException) when (!cancel.IsCancellationRequested)
            {
                throw new SchemaException("Schema took too long to answer.", 0);
            }
            using (res)
            {
                var text = await res.Content.ReadAsStringAsync().ConfigureAwait(false);
                object json = null;
                try { json = Json.Parse(text); } catch (FormatException) { }
                var status = (int)res.StatusCode;
                if (res.IsSuccessStatusCode && json != null) return json;
                var error = Json.Str(json, "error");
                if (error.Length == 0) error = status == 413 ? "That file is too large for Schema." : "Schema answered " + status.ToString(CultureInfo.InvariantCulture) + ".";
                throw new SchemaException(error, status);
            }
        }
    }
}
