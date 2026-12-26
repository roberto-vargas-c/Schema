using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Rhino;
using Rhino.Display;
using SchemaRhino.Core;
using SchemaRhino.UI;

namespace SchemaRhino
{
    /// <summary>
    /// What the plug-in does, for its commands and its panel alike. Everything here runs on Rhino's own thread and
    /// throws SchemaException with words that can be shown as they are (see Session.Try).
    /// </summary>
    public static class Actions
    {
        /// <summary>Connects Rhino to a Schema account: opens the browser and waits for the person to allow it there.</summary>
        public static void Connect(string server)
        {
            var plugin = SchemaPlugIn.Instance;
            server = SchemaClient.NormalizeServer(string.IsNullOrWhiteSpace(server) ? plugin.Server : server);
            using (var signIn = SignIn.Start(server))
            {
                if (!OpenInBrowser(signIn.AuthorizeUrl))
                    RhinoApp.WriteLine("Schema: open this address in your browser to connect: " + signIn.AuthorizeUrl);
                var result = Session.Run("Waiting for you to allow Rhino in the browser", async cancel =>
                {
                    var code = await signIn.WaitForCodeAsync(cancel).ConfigureAwait(false);
                    return await SchemaClient.ExchangeAsync(server, code, signIn.RedirectUri, signIn.Verifier, cancel).ConfigureAwait(false);
                });
                plugin.Server = server;
                plugin.Token = result.Key;
                plugin.AccountName = result.Value;
                plugin.Save();
                plugin.RaiseChanged();
                RhinoApp.WriteLine("Schema: connected as " + result.Value + ".");
            }
        }

        public static void Disconnect()
        {
            Session.Forget();
            RhinoApp.WriteLine("Schema: this computer forgot your account. To end the connection for good, disconnect Rhino on your Schema profile page.");
        }

        public static bool OpenInBrowser(string url)
        {
            try
            {
                System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(url) { UseShellExecute = true });
                return true;
            }
            catch
            {
                return false;
            }
        }

        public static Account Account() => Session.Run("Reading your boards", cancel => Session.Client().AccountAsync(cancel));

        /// <summary>The board this file sends to; asks which one when there is none yet. Null when the person cancels.</summary>
        public static BoardRef BoardFor(RhinoDoc doc)
        {
            return DocLink.Board(doc) ?? ChooseBoard(doc);
        }

        /// <summary>Asks which board this file sends to. Null when the person cancels.</summary>
        public static BoardRef ChooseBoard(RhinoDoc doc)
        {
            var account = Account();
            if (account.Workspaces.Count == 0) throw new SchemaException("You have no workspace on Schema where you can make boards.", 0);
            var board = BoardPicker.Ask(account, DocLink.Board(doc), DocLink.DocName(doc));
            if (board == null) return null;
            DocLink.SetBoard(doc, board);
            RhinoApp.WriteLine("Schema: this file now sends to “" + board.Title + "”.");
            return board;
        }

        /// <summary>
        /// Sends the selection (or the whole model) to the board. Sent again under the same name, the model on the board
        /// is brought up to date where it is.
        /// </summary>
        public static void SendModel(RhinoDoc doc, string name)
        {
            var client = Session.Client();
            var board = BoardFor(doc);
            if (board == null) throw new OperationCanceledException();
            name = string.IsNullOrWhiteSpace(name) ? DocLink.DocName(doc) : name.Trim();
            RhinoApp.SetCommandPrompt("Preparing the model");
            var file = Capture.Model(doc);
            var view = doc.Views.ActiveView;
            var upload = new ModelUpload
            {
                File = file.Bytes, Name = name, Key = Keys.Model(DocLink.DocId(doc), name), Doc = DocLink.DocName(doc), Layers = file.Layers,
                Poster = view == null ? null : Poster(view), ViewJson = view == null ? null : Capture.ViewJson(view.ActiveViewport),
            };
            var mb = (file.Bytes.Length / 1024.0 / 1024.0).ToString("0.0");
            var result = Session.Run("Sending “" + name + "” (" + mb + " MB) to Schema", cancel => client.SendModelAsync(board.Id, upload, cancel));
            Sent(doc, board, result, "“" + name + "”");
        }

        static byte[] Poster(RhinoView view)
        {
            try { return Capture.ViewPng(view, 1600, true); } catch { return null; }
        }

        /// <summary>
        /// Sends a picture of the active viewport. With words or a look, the picture gets an AI image node on the board
        /// that makes the render from it there.
        /// </summary>
        public static void SendView(RhinoDoc doc, string prompt, string style)
        {
            var client = Session.Client();
            var view = doc.Views.ActiveView ?? throw new SchemaException("There is no viewport to take a picture of.", 0);
            var board = BoardFor(doc);
            if (board == null) throw new OperationCanceledException();
            var name = view.ActiveViewport.Name;
            var upload = new ViewUpload
            {
                Picture = Capture.ViewPng(view, 2400, false), Name = name, Key = Keys.View(DocLink.DocId(doc), name), Doc = DocLink.DocName(doc),
                Prompt = prompt ?? "", Style = style ?? "",
            };
            var result = Session.Run("Sending the " + name + " view to Schema", cancel => client.SendViewAsync(board.Id, upload, cancel));
            Sent(doc, board, result, "The " + name + " view");
        }

        static void Sent(RhinoDoc doc, BoardRef board, SendResult result, string what)
        {
            RhinoApp.WriteLine("Schema: " + what + (result.Updated ? " was brought up to date on “" : " is on “") + board.Title + "”: " + result.Url);
        }

        public static RenderInfo RenderInfo(RhinoDoc doc)
        {
            var client = Session.Client();
            var board = BoardFor(doc);
            if (board == null) throw new OperationCanceledException();
            return Session.Run("Asking Schema about AI renders", cancel => client.RenderInfoAsync(board.Id, cancel));
        }

        /// <summary>An AI render of the active viewport as it is drawn now. Gives the picture's bytes.</summary>
        public static byte[] Render(RhinoDoc doc, string prompt, string style, string fidelity)
        {
            var client = Session.Client();
            var view = doc.Views.ActiveView ?? throw new SchemaException("There is no viewport to render.", 0);
            var board = BoardFor(doc);
            if (board == null) throw new OperationCanceledException();
            var picture = Capture.ViewPng(view, 1600, false);
            var aspect = Capture.Aspect(view);
            return Session.Run("Rendering the " + view.ActiveViewport.Name + " view (this takes a minute)",
                cancel => client.RenderAsync(board.Id, picture, prompt ?? "", style ?? "", string.IsNullOrEmpty(fidelity) ? "exact" : fidelity, aspect, cancel)).First();
        }

        /// <summary>Puts a render made here on the board, saying what it was made from.</summary>
        public static void SendRender(RhinoDoc doc, byte[] picture, string prompt, string style)
        {
            var client = Session.Client();
            var board = BoardFor(doc);
            if (board == null) throw new OperationCanceledException();
            var upload = new ViewUpload { Picture = picture, Name = "Render · " + DocLink.DocName(doc), Doc = DocLink.DocName(doc), MadePrompt = string.IsNullOrWhiteSpace(prompt) ? "Render" : prompt, MadeStyle = style ?? "" };
            var result = Session.Run("Sending the render to Schema", cancel => client.SendViewAsync(board.Id, upload, cancel));
            Sent(doc, board, result, "The render");
        }

        public static void OpenBoard(RhinoDoc doc)
        {
            var board = BoardFor(doc);
            if (board == null) throw new OperationCanceledException();
            OpenInBrowser(new SchemaClient(SchemaPlugIn.Instance.Server, null).BoardUrl(board.Id));
        }
    }
}
