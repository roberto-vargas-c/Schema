using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using SchemaRhino.Core;
using Xunit;

namespace SchemaRhino.Tests
{
    public class JsonTests
    {
        [Fact]
        public void ReadsWhatSchemaAnswers()
        {
            var json = Json.Parse("{ \"user\": {\"name\": \"Ana \\\"A\\\" Müller\\u00e9\", \"email\": null}, \"left\": 12, \"ok\": true, \"list\": [1, -2.5e1, \"x\", [], {}] }");
            Assert.Equal("Ana \"A\" Mülleré", Json.Str(Json.Obj(json, "user"), "name"));
            Assert.Equal("", Json.Str(Json.Obj(json, "user"), "email"));
            Assert.Equal(12, Json.Num(json, "left"));
            Assert.True(Json.Bool(json, "ok"));
            Assert.Equal(new object[] { 1.0, -25.0, "x" }, Json.List(json, "list").Take(3));
            Assert.Null(Json.Num(json, "missing"));
            Assert.Empty(Json.List(json, "missing"));
            Assert.Equal("", Json.Str(null, "anything"));
        }

        [Theory]
        [InlineData("")]
        [InlineData("{")]
        [InlineData("{\"a\":}")]
        [InlineData("[1,]")]
        [InlineData("{} extra")]
        [InlineData("\"open")]
        [InlineData("<html>Bad gateway</html>")]
        public void RefusesWhatIsNotJson(string text)
        {
            Assert.Throws<FormatException>(() => Json.Parse(text));
        }

        [Fact]
        public void WritesWhatItReads()
        {
            var value = new Dictionary<string, object>
            {
                ["key"] = "d1:mat:a", ["name"] = "Oak \"smoked\"\n\\", ["n"] = 2.5, ["i"] = 3, ["yes"] = true, ["none"] = null,
                ["list"] = new List<object> { 1.0, "two", new List<string> { "a" } },
            };
            var text = Json.Write(value);
            var back = Json.Obj(Json.Parse(text));
            Assert.Equal("Oak \"smoked\"\n\\", back["name"]);
            Assert.Equal(2.5, back["n"]);
            Assert.Equal(3.0, back["i"]);
            Assert.Equal(true, back["yes"]);
            Assert.Null(back["none"]);
            Assert.Equal(3, ((List<object>)back["list"]).Count);
        }

        [Fact]
        public void NumbersAreWrittenTheSameInEveryLanguage()
        {
            var before = Thread.CurrentThread.CurrentCulture;
            try
            {
                Thread.CurrentThread.CurrentCulture = new System.Globalization.CultureInfo("de-DE");
                Assert.Equal("[1.5,-0.25]", Json.Write(new List<object> { 1.5, -0.25 }));
                Assert.Equal(1.5, ((List<object>)Json.Parse("[1.5]"))[0]);
            }
            finally { Thread.CurrentThread.CurrentCulture = before; }
        }
    }

    public class KeyTests
    {
        [Fact]
        public void KeysOnlyUseWhatSchemaTakes()
        {
            var key = Keys.Model("3f2a9c", "Büro/Turm A");
            Assert.Matches("^[\\w.:\\- ]{1,160}$", key);
            Assert.StartsWith("3f2a9c:model:B", key);
            Assert.NotEqual(Keys.Model("3f2a9c", "Buro/Turm A"), key);
            Assert.NotEqual(Keys.Model("3f2a9c", "Büro"), Keys.View("3f2a9c", "Büro"));
            Assert.Equal("d:view:Perspective", Keys.View("d", " Perspective "));
            Assert.Equal("d:model:untitled", Keys.Model("d", ""));
            Assert.True(Keys.Model("d", new string('x', 400)).Length <= Keys.Max);
            Assert.Matches("^d:mat:[0-9a-f]{32}$", Keys.Material("d", Guid.NewGuid()));
        }

        [Fact]
        public void ColorsGoBothWays()
        {
            Assert.Equal("#a1774d", Hex.From(161, 119, 77));
            Assert.Equal("#00ff00", Hex.From(-4, 300, 0));
            Assert.True(Hex.TryParse("#A1774D", out var r, out var g, out var b));
            Assert.Equal((161, 119, 77), (r, g, b));
            Assert.False(Hex.TryParse("brown", out _, out _, out _));
            Assert.False(Hex.TryParse("#12345", out _, out _, out _));
            Assert.False(Hex.TryParse(null, out _, out _, out _));
        }
    }

    public class SignInTests
    {
        static string Query(string url, string name) => SignIn.Param(new Uri(url).Query.TrimStart('?'), name);

        [Fact]
        public void AsksSchemaWithAChallengeForItsSecret()
        {
            using var signIn = SignIn.Start("https://schema.example/");
            Assert.StartsWith("https://schema.example/connect/rhino?", signIn.AuthorizeUrl);
            Assert.Matches("^http://127\\.0\\.0\\.1:\\d+/schema/callback$", signIn.RedirectUri);
            Assert.Equal(signIn.RedirectUri, Query(signIn.AuthorizeUrl, "redirect_uri"));
            Assert.Matches("^[A-Za-z0-9._~-]{43,128}$", signIn.Verifier);
            var challenge = Query(signIn.AuthorizeUrl, "code_challenge");
            Assert.Matches("^[A-Za-z0-9_-]{43}$", challenge);
            var expected = Convert.ToBase64String(SHA256.HashData(Encoding.ASCII.GetBytes(signIn.Verifier))).TrimEnd('=').Replace('+', '-').Replace('/', '_');
            Assert.Equal(expected, challenge);
            Assert.DoesNotContain(signIn.Verifier, signIn.AuthorizeUrl);
        }

        [Fact]
        public async Task TakesTheCodeTheBrowserBringsBack()
        {
            using var signIn = SignIn.Start("https://schema.example");
            var state = Query(signIn.AuthorizeUrl, "state");
            var wait = signIn.WaitForCodeAsync(CancellationToken.None);
            using var browser = new HttpClient();
            // a stray request and one with the wrong state don't end the wait
            Assert.Equal(HttpStatusCode.NotFound, (await browser.GetAsync(signIn.RedirectUri.Replace("/schema/callback", "/favicon.ico"))).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await browser.GetAsync(signIn.RedirectUri + "?code=stolen&state=wrong")).StatusCode);
            Assert.False(wait.IsCompleted);
            var page = await browser.GetStringAsync(signIn.RedirectUri + "?code=abc.def-123&state=" + Uri.EscapeDataString(state));
            Assert.Contains("Rhino is connected", page);
            Assert.Equal("abc.def-123", await wait);
        }

        [Fact]
        public async Task SaysSoWhenThePersonCancels()
        {
            using var signIn = SignIn.Start("https://schema.example");
            var state = Query(signIn.AuthorizeUrl, "state");
            var wait = signIn.WaitForCodeAsync(CancellationToken.None);
            using var browser = new HttpClient();
            await browser.GetStringAsync(signIn.RedirectUri + "?error=access_denied&state=" + Uri.EscapeDataString(state));
            var e = await Assert.ThrowsAsync<SchemaException>(() => wait);
            Assert.Contains("Cancel", e.Message);
        }

        [Fact]
        public async Task StopsWaitingWhenCancelled()
        {
            using var signIn = SignIn.Start("https://schema.example");
            using var cancel = new CancellationTokenSource();
            var wait = signIn.WaitForCodeAsync(cancel.Token);
            cancel.Cancel();
            await Assert.ThrowsAnyAsync<OperationCanceledException>(() => wait);
        }
    }

    /// <summary>Stands in for Schema: keeps what was asked and answers what the test says.</summary>
    sealed class FakeSchema : HttpMessageHandler
    {
        public readonly List<(HttpMethod Method, string Url, string Auth, string Body, string Type)> Requests = new();
        public Func<string, (int Status, string Body)> Answer = _ => (200, "{}");

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel)
        {
            var body = request.Content == null ? "" : Encoding.Latin1.GetString(await request.Content.ReadAsByteArrayAsync(cancel));
            Requests.Add((request.Method, request.RequestUri.AbsoluteUri, request.Headers.Authorization?.ToString() ?? "", body, request.Content?.Headers.ContentType?.MediaType ?? ""));
            var (status, text) = Answer(request.RequestUri.AbsolutePath);
            return new HttpResponseMessage((HttpStatusCode)status) { Content = new StringContent(text, Encoding.UTF8, "application/json") };
        }
    }

    public class ClientTests
    {
        const string Server = "https://schema.example";
        static readonly byte[] Png = { 0x89, (byte)'P', (byte)'N', (byte)'G', 1, 2, 3 };

        [Theory]
        [InlineData("", "https://schematrace.app")]
        [InlineData("schema.example/", "https://schema.example")]
        [InlineData(" https://schema.example/w/1 ", "https://schema.example")]
        [InlineData("http://localhost:3000", "http://localhost:3000")]
        public void TidiesAServerAddress(string typed, string expected)
        {
            Assert.Equal(expected, SchemaClient.NormalizeServer(typed));
        }

        [Theory]
        [InlineData("http://schema.example")]
        [InlineData("ftp://schema.example")]
        [InlineData("https://user:pw@schema.example")]
        [InlineData("not an address")]
        public void RefusesAnAddressItWouldNotTrust(string typed)
        {
            Assert.Throws<SchemaException>(() => SchemaClient.NormalizeServer(typed));
        }

        [Fact]
        public async Task TradesTheCodeWithItsSecret()
        {
            var fake = new FakeSchema { Answer = _ => (200, "{\"token\":\"sch_abc\",\"user\":{\"name\":\"Ana\",\"email\":\"ana@example.com\"}}") };
            var result = await SchemaClient.ExchangeAsync(Server, "the-code", "http://127.0.0.1:5000/schema/callback", "the-verifier", CancellationToken.None, fake);
            Assert.Equal("sch_abc", result.Key);
            Assert.Equal("Ana", result.Value);
            var req = Assert.Single(fake.Requests);
            Assert.Equal(Server + "/api/apps/token", req.Url);
            Assert.Equal("", req.Auth);
            var sent = Json.Parse(req.Body);
            Assert.Equal("the-code", Json.Str(sent, "code"));
            Assert.Equal("http://127.0.0.1:5000/schema/callback", Json.Str(sent, "redirect_uri"));
            Assert.Equal("the-verifier", Json.Str(sent, "code_verifier"));
        }

        [Fact]
        public async Task ReadsThePersonsBoards()
        {
            var fake = new FakeSchema { Answer = _ => (200, "{\"user\":{\"name\":\"Ana\",\"email\":\"a@b.c\"},\"workspaces\":[{\"id\":\"w1\",\"name\":\"Studio\",\"boards\":[{\"id\":\"b1\",\"title\":\"Tower\",\"url\":\"https://schema.example/board/b1\"}]}]}") };
            var account = await new SchemaClient(Server, "sch_abc", fake).AccountAsync(CancellationToken.None);
            Assert.Equal("Ana", account.Name);
            var ws = Assert.Single(account.Workspaces);
            Assert.Equal("Studio", ws.Name);
            Assert.Equal("Tower", Assert.Single(ws.Boards).Title);
            Assert.Equal("Bearer sch_abc", fake.Requests[0].Auth);
        }

        [Fact]
        public async Task SendsAModelAsTheFormSchemaReads()
        {
            var fake = new FakeSchema { Answer = _ => (200, "{\"url\":\"https://schema.example/board/b1\",\"item\":\"e1\",\"updated\":true}") };
            var client = new SchemaClient(Server, "sch_abc", fake);
            var result = await client.SendModelAsync("b1", new ModelUpload
            {
                File = Encoding.ASCII.GetBytes("3D Geometry File Format"), Name = "Büro Turm", Key = "d1:model:x", Doc = "Tower", Poster = Png,
                ViewJson = "{\"position\":[1,2,3],\"target\":[0,0,0],\"up\":\"z\"}", Layers = new List<string> { "Walls", "Roof › Tiles" },
            }, CancellationToken.None);
            Assert.True(result.Updated);
            Assert.Equal("e1", result.Item);
            var req = Assert.Single(fake.Requests);
            Assert.Equal(Server + "/api/apps/boards/b1/models", req.Url);
            Assert.Equal("multipart/form-data", req.Type);
            Assert.Contains("name=\"file\"; filename=\"B_ro Turm.3dm\"", req.Body);
            Assert.Contains("Content-Type: model/x-3dm", req.Body);
            Assert.Contains("3D Geometry File Format", req.Body);
            Assert.Contains("name=\"poster\"; filename=\"poster.png\"", req.Body);
            Assert.Contains("name=\"key\"", req.Body);
            Assert.Contains("d1:model:x", req.Body);
            Assert.Contains("name=\"view\"", req.Body);
            Assert.Contains("name=\"layers\"", req.Body);
            // the name travels in full, as UTF-8
            Assert.Contains(Encoding.Latin1.GetString(Encoding.UTF8.GetBytes("Büro Turm")), req.Body);
        }

        [Fact]
        public async Task SendsAViewWithWhatToRenderFromIt()
        {
            var fake = new FakeSchema { Answer = _ => (200, "{\"url\":\"u\",\"item\":\"e2\",\"updated\":false}") };
            var result = await new SchemaClient(Server, "sch_abc", fake).SendViewAsync("b 1", new ViewUpload { Picture = Png, Name = "Perspective", Key = "d1:view:Perspective", Prompt = "brick at dusk", Style = "photo-dusk" }, CancellationToken.None);
            Assert.False(result.Updated);
            var req = Assert.Single(fake.Requests);
            Assert.Equal(Server + "/api/apps/boards/b%201/views", req.Url);
            Assert.Contains("Content-Type: image/png", req.Body);
            Assert.Contains("brick at dusk", req.Body);
            Assert.Contains("photo-dusk", req.Body);
            Assert.DoesNotContain("name=\"made\"", req.Body);
        }

        [Fact]
        public async Task RendersAndReadsThePicturesBack()
        {
            var fake = new FakeSchema { Answer = path => path.EndsWith("/render") ? (200, "{\"images\":[\"data:image/png;base64," + Convert.ToBase64String(Png) + "\",\"https://elsewhere.example/x.png\"],\"cost\":{}}") : (404, "{}") };
            var pictures = await new SchemaClient(Server, "sch_abc", fake).RenderAsync("b1", Png, "timber", "interior", "exact", "16:9", CancellationToken.None);
            // the picture kept elsewhere isn't fetched
            Assert.Equal(Png, Assert.Single(pictures));
            var req = Assert.Single(fake.Requests);
            Assert.Contains("name=\"action\"", req.Body);
            Assert.Contains("name=\"image\"; filename=\"view.png\"", req.Body);
            Assert.Contains("16:9", req.Body);
        }

        [Fact]
        public async Task ReadsAndSendsMaterials()
        {
            var fake = new FakeSchema
            {
                Answer = path => (200, "{\"materials\":[{\"id\":\"e1\",\"code\":\"M01\",\"name\":\"Oak\",\"finish\":\"Oiled\",\"cost\":120,\"color\":\"#a1774d\",\"picture\":\"https://schema.example/api/assets/t1\"},{\"id\":\"e2\",\"code\":\"M02\",\"name\":\"Paint\",\"color\":\"nope\"}],\"added\":1,\"updated\":2,\"url\":\"u\"}"),
            };
            var client = new SchemaClient(Server, "sch_abc", fake);
            var list = await client.MaterialsAsync("b1", CancellationToken.None);
            Assert.Equal(2, list.Count);
            Assert.Equal(("M01", "Oak", "Oiled", 120.0, "#a1774d"), (list[0].Code, list[0].Name, list[0].Finish, list[0].Cost.Value, list[0].Color));
            Assert.True(client.IsOwn(list[0].Picture));
            Assert.Equal("#cccccc", list[1].Color);
            Assert.Null(list[1].Cost);

            var result = await client.SendMaterialsAsync("b1", new List<MaterialUpload>
            {
                new MaterialUpload { Key = "d1:mat:a", Name = "Oak", Color = "#a1774d", Finish = "Oiled", Texture = Png },
                new MaterialUpload { Key = "d1:mat:b", Name = "Glass", Color = "#ccddee" },
            }, "Materials · Tower", "Tower", CancellationToken.None);
            Assert.Equal((1, 2), (result.Added, result.Updated));
            var req = fake.Requests[1];
            Assert.Equal(Server + "/api/apps/boards/b1/materials", req.Url);
            Assert.Contains("name=\"texture:d1:mat:a\"", req.Body);
            Assert.DoesNotContain("name=\"texture:d1:mat:b\"", req.Body);
            Assert.Contains("[{\"key\":\"d1:mat:a\",\"name\":\"Oak\",\"color\":\"#a1774d\",\"finish\":\"Oiled\"},{\"key\":\"d1:mat:b\",\"name\":\"Glass\",\"color\":\"#ccddee\"}]", req.Body);
        }

        [Fact]
        public async Task FetchesPicturesOnlyFromSchemaAndWithoutTheToken()
        {
            var fake = new FakeSchema();
            var client = new SchemaClient(Server, "sch_abc", fake);
            await client.DownloadAsync(Server + "/api/assets/t1", CancellationToken.None);
            Assert.Equal("", Assert.Single(fake.Requests).Auth);
            await Assert.ThrowsAsync<SchemaException>(() => client.DownloadAsync("https://elsewhere.example/x.png", CancellationToken.None));
            await Assert.ThrowsAsync<SchemaException>(() => client.DownloadAsync("https://schema.example.evil.example/x.png", CancellationToken.None));
            await Assert.ThrowsAsync<SchemaException>(() => client.DownloadAsync("http://169.254.169.254/latest", CancellationToken.None));
            Assert.Single(fake.Requests);
        }

        [Fact]
        public async Task ShowsSchemasOwnWordsWhenItRefuses()
        {
            var fake = new FakeSchema { Answer = _ => (403, "{\"error\":\"You can't edit that board\"}") };
            var e = await Assert.ThrowsAsync<SchemaException>(() => new SchemaClient(Server, "sch_abc", fake).AccountAsync(CancellationToken.None));
            Assert.Equal("You can't edit that board", e.Message);
            Assert.Equal(403, e.Status);
            Assert.False(e.SignedOut);

            fake.Answer = _ => (401, "{\"error\":\"Connect your Schema account again\"}");
            e = await Assert.ThrowsAsync<SchemaException>(() => new SchemaClient(Server, "sch_abc", fake).AccountAsync(CancellationToken.None));
            Assert.True(e.SignedOut);

            fake.Answer = _ => (502, "<html>Bad gateway</html>");
            e = await Assert.ThrowsAsync<SchemaException>(() => new SchemaClient(Server, "sch_abc", fake).AccountAsync(CancellationToken.None));
            Assert.Equal("Schema answered 502.", e.Message);
        }

        [Fact]
        public void KnowsAPictureByHowItBegins()
        {
            Assert.Equal("image/png", SchemaClient.PictureType(Png));
            Assert.Equal("image/jpeg", SchemaClient.PictureType(new byte[] { 0xff, 0xd8, 0xff, 0xe0 }));
            Assert.Equal("image/webp", SchemaClient.PictureType(Encoding.ASCII.GetBytes("RIFF0000WEBPVP8 ")));
            Assert.Equal(Png, SchemaClient.DataUri("data:image/png;base64," + Convert.ToBase64String(Png)));
            Assert.Null(SchemaClient.DataUri("data:text/plain,hello"));
            Assert.Null(SchemaClient.DataUri("https://schema.example/x.png"));
        }
    }
}
