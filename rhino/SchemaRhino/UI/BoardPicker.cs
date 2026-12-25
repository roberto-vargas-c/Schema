using System;
using System.Linq;
using Eto.Drawing;
using Eto.Forms;
using Rhino.UI;
using SchemaRhino.Core;

namespace SchemaRhino.UI
{
    /// <summary>Asks which board a Rhino file sends to: one of the person's boards, or a new one.</summary>
    public sealed class BoardPicker : Dialog<BoardRef>
    {
        readonly DropDown workspaces = new DropDown();
        readonly ListBox boards = new ListBox { Height = 260 };
        readonly TextBox title = new TextBox();
        readonly Account account;

        BoardPicker(Account account, BoardRef current, string docName)
        {
            this.account = account;
            Title = "Choose a Schema board";
            Padding = new Padding(12);
            Resizable = true;
            MinimumSize = new Size(380, 420);
            title.PlaceholderText = "Name of a new board";
            title.Text = docName;

            foreach (var w in account.Workspaces) workspaces.Items.Add(new ListItem { Text = w.Name, Key = w.Id });
            var start = account.Workspaces.FindIndex(w => current != null && w.Boards.Any(b => b.Id == current.Id));
            workspaces.SelectedIndex = Math.Max(0, start);
            workspaces.SelectedIndexChanged += (s, e) => Fill(null);
            Fill(current?.Id);

            var ok = new Button { Text = "Use this board" };
            ok.Click += (s, e) =>
            {
                var w = Workspace();
                var i = boards.SelectedIndex;
                if (w == null || i < 0 || i >= w.Boards.Count) return;
                Close(w.Boards[i]);
            };
            boards.MouseDoubleClick += (s, e) => ok.PerformClick();
            var cancel = new Button { Text = "Cancel" };
            cancel.Click += (s, e) => Close(null);
            var create = new Button { Text = "New board" };
            create.Click += (s, e) =>
            {
                var w = Workspace();
                var name = (title.Text ?? "").Trim();
                if (w == null || name.Length == 0) return;
                BoardRef made = null;
                if (Session.Try(() => made = Session.Run("Making the board", c => Session.Client().CreateBoardAsync(w.Id, name, c))) && made != null) Close(made);
            };
            DefaultButton = ok;
            AbortButton = cancel;

            Content = new TableLayout
            {
                Spacing = new Size(8, 8),
                Rows =
                {
                    new TableRow(new Label { Text = "Workspace" }),
                    new TableRow(workspaces),
                    new TableRow(new Label { Text = "Boards you can edit" }),
                    new TableRow(boards) { ScaleHeight = true },
                    new TableRow(new TableLayout { Spacing = new Size(8, 0), Rows = { new TableRow(new TableCell(title, true), create) } }),
                    new TableRow(new TableLayout { Spacing = new Size(8, 0), Rows = { new TableRow(null, cancel, ok) } }),
                },
            };
        }

        WorkspaceRef Workspace()
        {
            var i = workspaces.SelectedIndex;
            return i >= 0 && i < account.Workspaces.Count ? account.Workspaces[i] : null;
        }

        void Fill(string selectId)
        {
            boards.Items.Clear();
            var w = Workspace();
            if (w == null) return;
            foreach (var b in w.Boards) boards.Items.Add(new ListItem { Text = b.Title, Key = b.Id });
            var i = selectId == null ? -1 : w.Boards.FindIndex(b => b.Id == selectId);
            if (i >= 0) boards.SelectedIndex = i;
        }

        /// <summary>Shows the dialog. Null when the person cancels.</summary>
        public static BoardRef Ask(Account account, BoardRef current, string docName)
        {
            using (var dialog = new BoardPicker(account, current, docName))
                return dialog.ShowModal(RhinoEtoApp.MainWindow);
        }
    }
}
