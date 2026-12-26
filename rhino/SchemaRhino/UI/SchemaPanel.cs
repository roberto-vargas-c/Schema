using System;
using System.IO;
using System.Runtime.InteropServices;
using Eto.Drawing;
using Eto.Forms;
using Rhino;
using SchemaRhino.Core;

namespace SchemaRhino.UI
{
    /// <summary>
    /// The Schema panel, docked with Rhino's other panels: the account and the board this file sends to, buttons for
    /// sending, AI renders of the viewport, materials both ways, and the board itself beside the model.
    /// </summary>
    [Guid("2b9c4e0a-6f13-4d8b-8a57-c1e3f7a905d2")]
    public sealed class SchemaPanel : Panel
    {
        readonly Label account = new Label();
        readonly Button connect = new Button();
        readonly Label board = new Label { Wrap = WrapMode.Word };
        readonly TextBox modelName = new TextBox { PlaceholderText = "Name on the board (the file's name when empty)" };
        readonly CheckBox withNode = new CheckBox { Text = "Add an AI image node next to the view" };
        readonly TextArea prompt = new TextArea { Height = 70, Wrap = true };
        readonly DropDown style = new DropDown();
        readonly DropDown fidelity = new DropDown();
        readonly ImageView result = new ImageView { Height = 220 };
        readonly Label renderNote = new Label { Wrap = WrapMode.Word };
        readonly Button addRender = new Button { Text = "Add to the board", Enabled = false };
        readonly Button saveRender = new Button { Text = "Save…", Enabled = false };
        readonly Panel webHolder = new Panel();
        readonly TabControl tabs = new TabControl();
        WebView web;
        string webBoard = "";
        byte[] rendered;
        string renderedPrompt = "", renderedStyle = "";
        bool stylesRead;

        public SchemaPanel()
        {
            fidelity.Items.Add(new ListItem { Text = "Keep the view exactly", Key = "exact" });
            fidelity.Items.Add(new ListItem { Text = "Balanced", Key = "balanced" });
            fidelity.Items.Add(new ListItem { Text = "Free", Key = "free" });
            fidelity.SelectedIndex = 0;
            style.Items.Add(new ListItem { Text = "No look", Key = "" });
            style.SelectedIndex = 0;

            connect.Click += (s, e) => Do(() => { if (SchemaPlugIn.Instance.Connected) Actions.Disconnect(); else Actions.Connect(null); });
            var choose = Button("Choose board…", doc => Actions.ChooseBoard(doc));
            var open = Button("Open in browser", doc => Actions.OpenBoard(doc));

            var sendModel = Button("Send selection or model", doc => Actions.SendModel(doc, modelName.Text));
            var sendView = Button("Send this view", doc => Actions.SendView(doc, withNode.Checked == true ? prompt.Text : "", withNode.Checked == true ? Key(style) : ""));
            var send = new TabPage
            {
                Text = "Send",
                Padding = new Padding(8),
                Content = Stack(
                    new Label { Text = "Sends the selected objects, or the whole model when nothing is selected. Send again under the same name and the model on the board is brought up to date.", Wrap = WrapMode.Word },
                    modelName, sendModel,
                    new Label { Text = "A picture of the active viewport, as it is drawn now.", Wrap = WrapMode.Word },
                    withNode, sendView),
            };

            var render = Button("Render this view", doc =>
            {
                var bytes = Actions.Render(doc, prompt.Text, Key(style), Key(fidelity));
                rendered = bytes;
                renderedPrompt = prompt.Text ?? "";
                renderedStyle = Key(style);
                try { result.Image = new Bitmap(bytes); renderNote.Text = ""; }
                catch { result.Image = null; renderNote.Text = "The render is ready, but this picture format can't be shown here. Add it to the board or save it."; }
                addRender.Enabled = saveRender.Enabled = true;
            });
            addRender.Click += (s, e) => Do(doc => Actions.SendRender(doc, rendered, renderedPrompt, renderedStyle));
            saveRender.Click += (s, e) => Do(SaveRender);
            var renderTab = new TabPage
            {
                Text = "Render",
                Padding = new Padding(8),
                Content = Stack(
                    new Label { Text = "What the render should show (materials, light, surroundings)" }, prompt,
                    new Label { Text = "Look" }, style,
                    new Label { Text = "How closely to follow the view" }, fidelity,
                    render, result, renderNote,
                    new TableLayout { Spacing = new Size(8, 0), Rows = { new TableRow(addRender, saveRender, null) } }),
            };

            var materials = new TabPage
            {
                Text = "Materials",
                Padding = new Padding(8),
                Content = Stack(
                    new Label { Text = "Makes a Rhino material for every swatch on the board, with its picture as the texture.", Wrap = WrapMode.Word },
                    Button("Bring the board's materials into Rhino", doc => Materials.FromBoard(doc)),
                    new Label { Text = "Puts Rhino's materials on the board as swatches: those of the selected objects, or all of them.", Wrap = WrapMode.Word },
                    Button("Send Rhino's materials to the board", doc => Materials.ToBoard(doc))),
            };

            var boardTab = new TabPage { Text = "Board", Content = webHolder };
            tabs.Pages.Add(send);
            tabs.Pages.Add(renderTab);
            tabs.Pages.Add(materials);
            tabs.Pages.Add(boardTab);
            tabs.SelectedIndexChanged += (s, e) =>
            {
                if (tabs.SelectedPage == boardTab) ShowBoard();
                if (tabs.SelectedPage == renderTab) ReadStyles();
            };

            Content = new TableLayout
            {
                Padding = new Padding(8),
                Spacing = new Size(6, 6),
                Rows =
                {
                    new TableRow(new TableLayout { Spacing = new Size(8, 0), Rows = { new TableRow(new TableCell(account, true), connect) } }),
                    new TableRow(board),
                    new TableRow(new TableLayout { Spacing = new Size(8, 0), Rows = { new TableRow(choose, open, null) } }),
                    new TableRow(tabs) { ScaleHeight = true },
                },
            };

            SchemaPlugIn.Instance.Changed += (s, e) => Application.Instance.AsyncInvoke(Refresh);
            RhinoDoc.EndOpenDocument += (s, e) => Application.Instance.AsyncInvoke(Refresh);
            RhinoDoc.ActiveDocumentChanged += (s, e) => Application.Instance.AsyncInvoke(Refresh);
            Refresh();
        }

        /// <summary>Opens the panel on its Render tab.</summary>
        public void ShowRender() => tabs.SelectedIndex = 1;

        static string Key(DropDown d) => d.SelectedKey ?? "";

        static StackLayout Stack(params Control[] controls)
        {
            var stack = new StackLayout { Spacing = 8, HorizontalContentAlignment = HorizontalAlignment.Stretch };
            foreach (var c in controls) stack.Items.Add(c);
            return stack;
        }

        Button Button(string text, Action<RhinoDoc> action)
        {
            var button = new Button { Text = text };
            button.Click += (s, e) => Do(action);
            return button;
        }

        void Do(Action<RhinoDoc> action)
        {
            var doc = RhinoDoc.ActiveDoc;
            if (doc == null) return;
            Session.Try(() => action(doc));
            Refresh();
        }

        void Do(Action action)
        {
            Session.Try(action);
            Refresh();
        }

        void Refresh()
        {
            var plugin = SchemaPlugIn.Instance;
            account.Text = plugin.Connected ? "Connected as " + (plugin.AccountName.Length > 0 ? plugin.AccountName : "your account") : "Not connected to Schema";
            connect.Text = plugin.Connected ? "Disconnect" : "Connect…";
            var doc = RhinoDoc.ActiveDoc;
            var b = doc == null ? null : DocLink.Board(doc);
            board.Text = b == null ? "No board chosen for this file yet." : "Board: " + (b.Title.Length > 0 ? b.Title : b.Id);
            tabs.Enabled = plugin.Connected;
            if (web != null && tabs.SelectedIndex == 3) ShowBoard();
        }

        /// <summary>The looks Schema offers for renders, read once the Render tab is first opened with a board chosen.</summary>
        void ReadStyles()
        {
            var doc = RhinoDoc.ActiveDoc;
            if (stylesRead || doc == null || !SchemaPlugIn.Instance.Connected || DocLink.Board(doc) == null) return;
            Session.Try(() =>
            {
                var info = Actions.RenderInfo(doc);
                stylesRead = true;
                foreach (var s in info.Styles) style.Items.Add(new ListItem { Text = s.Name, Key = s.Id });
                renderNote.Text = !info.Enabled ? "AI renders aren't set up on this Schema yet."
                    : info.Left.HasValue ? info.Left.Value + " AI pictures left today." : "Renders use your own Magnific account.";
            });
        }

        /// <summary>
        /// Shows the chosen board in the Board tab. It is the same page as in a browser, so the first time it asks to
        /// sign in: the panel keeps that sign-in for itself.
        /// </summary>
        void ShowBoard()
        {
            var doc = RhinoDoc.ActiveDoc;
            var b = doc == null ? null : DocLink.Board(doc);
            if (b == null)
            {
                webHolder.Content = new Label { Text = "Choose a board first.", TextAlignment = TextAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
                web = null;
                webBoard = "";
                return;
            }
            if (web != null && webBoard == b.Id) return;
            try
            {
                if (web == null) web = new WebView();
                web.Url = new Uri(new SchemaClient(SchemaPlugIn.Instance.Server, null).BoardUrl(b.Id));
                webBoard = b.Id;
                webHolder.Content = web;
            }
            catch (Exception e)
            {
                web = null;
                webHolder.Content = new Label { Text = "The board can't be shown inside Rhino on this computer (" + e.Message + "). Use Open in browser.", Wrap = WrapMode.Word };
            }
        }

        void SaveRender()
        {
            if (rendered == null) return;
            var type = SchemaClient.PictureType(rendered);
            var ext = type == "image/jpeg" ? ".jpg" : type == "image/webp" ? ".webp" : ".png";
            var dialog = new SaveFileDialog { Title = "Save the render", FileName = "Render" + ext };
            dialog.Filters.Add(new FileFilter("Picture", ext));
            if (dialog.ShowDialog(this) != DialogResult.Ok) return;
            var path = dialog.FileName;
            if (!path.EndsWith(ext, StringComparison.OrdinalIgnoreCase)) path += ext;
            File.WriteAllBytes(path, rendered);
            RhinoApp.WriteLine("Schema: render saved to " + path);
        }
    }
}
