using System;
using System.Runtime.InteropServices;
using Rhino;
using Rhino.PlugIns;
using Rhino.UI;
using SchemaRhino.Core;
using SchemaRhino.UI;

[assembly: Guid("7d1f6a52-3b0e-4c57-9a41-5e2c8f0b6d13")]
[assembly: PlugInDescription(DescriptionType.Organization, "Schema")]
[assembly: PlugInDescription(DescriptionType.WebSite, "https://schematrace.app")]
[assembly: PlugInDescription(DescriptionType.Icon, "SchemaRhino.schema.ico")]

namespace SchemaRhino
{
    /// <summary>
    /// Schema for Rhino: sends models, views and materials to Schema boards, renders viewports with AI, and shows the
    /// board in a panel. What it remembers between sessions (the server, the token of the connected account, the last
    /// board) is kept in Rhino's own settings for this plug-in.
    /// </summary>
    public class SchemaPlugIn : PlugIn
    {
        public static SchemaPlugIn Instance { get; private set; }

        public SchemaPlugIn() { Instance = this; }

        /// <summary>Loaded when Rhino starts, so the Schema panel is there with the others.</summary>
        public override PlugInLoadTime LoadTime => PlugInLoadTime.AtStartup;

        protected override LoadReturnCode OnLoad(ref string errorMessage)
        {
            Panels.RegisterPanel(this, typeof(SchemaPanel), "Schema", typeof(SchemaPlugIn).Assembly, "SchemaRhino.schema.ico", PanelType.System);
            return LoadReturnCode.Success;
        }

        public string Server
        {
            get => Settings.GetString("Server", SchemaClient.DefaultServer);
            set => Settings.SetString("Server", value);
        }

        /// <summary>The token of the connected account; empty when Rhino isn't connected.</summary>
        public string Token
        {
            get => Settings.GetString("Token", "");
            set => Settings.SetString("Token", value ?? "");
        }

        public string AccountName
        {
            get => Settings.GetString("AccountName", "");
            set => Settings.SetString("AccountName", value ?? "");
        }

        /// <summary>The board used last, offered for files that have none of their own yet.</summary>
        public string LastBoardId
        {
            get => Settings.GetString("LastBoardId", "");
            set => Settings.SetString("LastBoardId", value ?? "");
        }

        public string LastBoardTitle
        {
            get => Settings.GetString("LastBoardTitle", "");
            set => Settings.SetString("LastBoardTitle", value ?? "");
        }

        public bool Connected => Token.Length > 0;

        /// <summary>Told when the account or the chosen board changes, so the panel can show it.</summary>
        public event EventHandler Changed;
        public void RaiseChanged() => Changed?.Invoke(this, EventArgs.Empty);

        public void Save() => SaveSettings();
    }
}
