using System;
using Rhino;
using Rhino.Commands;
using Rhino.Input;
using Rhino.Input.Custom;
using Rhino.UI;
using SchemaRhino.Core;
using SchemaRhino.UI;

namespace SchemaRhino.Commands
{
    /// <summary>Connects Rhino to a Schema account, in the browser. The Server option is for a Schema of your own.</summary>
    public class SchemaConnect : Command
    {
        public override string EnglishName => "SchemaConnect";

        protected override Result RunCommand(RhinoDoc doc, RunMode mode)
        {
            var server = SchemaPlugIn.Instance.Server;
            if (mode == RunMode.Scripted)
            {
                var get = new GetString();
                get.SetCommandPrompt("Schema address");
                get.SetDefaultString(server);
                get.AcceptNothing(true);
                var got = get.Get();
                if (got == GetResult.Cancel) return Result.Cancel;
                if (got == GetResult.String) server = get.StringResult();
            }
            return Session.Try(() => Actions.Connect(server)) ? Result.Success : Result.Failure;
        }
    }

    /// <summary>Forgets the connected Schema account on this computer.</summary>
    public class SchemaDisconnect : Command
    {
        public override string EnglishName => "SchemaDisconnect";

        protected override Result RunCommand(RhinoDoc doc, RunMode mode)
        {
            Actions.Disconnect();
            return Result.Success;
        }
    }

    /// <summary>Chooses the board this Rhino file sends to.</summary>
    public class SchemaBoard : Command
    {
        public override string EnglishName => "SchemaBoard";

        protected override Result RunCommand(RhinoDoc doc, RunMode mode)
        {
            BoardRef board = null;
            if (!Session.Try(() => board = Actions.ChooseBoard(doc))) return Result.Failure;
            return board == null ? Result.Cancel : Result.Success;
        }
    }

    /// <summary>
    /// Sends the selected objects (or the whole model) to the board. Run again with the same Name, the model on the
    /// board is brought up to date where it is.
    /// </summary>
    public class SchemaSend : Command
    {
        public override string EnglishName => "SchemaSend";

        protected override Result RunCommand(RhinoDoc doc, RunMode mode)
        {
            var name = DocLink.DocName(doc);
            if (mode == RunMode.Scripted)
            {
                var get = new GetString();
                get.SetCommandPrompt("Name on the board");
                get.SetDefaultString(name);
                get.AcceptNothing(true);
                var got = get.GetLiteralString();
                if (got == GetResult.Cancel) return Result.Cancel;
                if (got == GetResult.String && !string.IsNullOrWhiteSpace(get.StringResult())) name = get.StringResult();
            }
            return Session.Try(() => Actions.SendModel(doc, name)) ? Result.Success : Result.Failure;
        }
    }

    /// <summary>
    /// Sends a picture of the active viewport to the board. With AIRender=Yes it also asks what the render should show
    /// and puts an AI image node next to the picture on the board.
    /// </summary>
    public class SchemaSendView : Command
    {
        bool aiRender;

        public override string EnglishName => "SchemaSendView";

        protected override Result RunCommand(RhinoDoc doc, RunMode mode)
        {
            var toggle = new OptionToggle(aiRender, "No", "Yes");
            var get = new GetOption();
            get.SetCommandPrompt("Send this view to Schema (press Enter)");
            get.AddOptionToggle("AIRender", ref toggle);
            get.AcceptNothing(true);
            while (true)
            {
                var got = get.Get();
                if (got == GetResult.Cancel) return Result.Cancel;
                if (got == GetResult.Option) continue;
                break;
            }
            aiRender = toggle.CurrentValue;
            var prompt = "";
            if (aiRender)
            {
                var words = new GetString();
                words.SetCommandPrompt("What should the render show");
                words.AcceptNothing(true);
                var got = words.GetLiteralString();
                if (got == GetResult.Cancel) return Result.Cancel;
                prompt = got == GetResult.String ? words.StringResult() : "";
                if (string.IsNullOrWhiteSpace(prompt)) prompt = "A photorealistic render of this view";
            }
            return Session.Try(() => Actions.SendView(doc, prompt, "")) ? Result.Success : Result.Failure;
        }
    }

    /// <summary>Materials both ways: the board's swatches into Rhino, or Rhino's materials onto the board.</summary>
    public class SchemaMaterials : Command
    {
        public override string EnglishName => "SchemaMaterials";

        protected override Result RunCommand(RhinoDoc doc, RunMode mode)
        {
            var get = new GetOption();
            get.SetCommandPrompt("Materials");
            var fromBoard = get.AddOption("FromBoard");
            var toBoard = get.AddOption("ToBoard");
            if (get.Get() != GetResult.Option) return Result.Cancel;
            var index = get.OptionIndex();
            if (index == fromBoard) return Session.Try(() => Materials.FromBoard(doc)) ? Result.Success : Result.Failure;
            if (index == toBoard) return Session.Try(() => Materials.ToBoard(doc)) ? Result.Success : Result.Failure;
            return Result.Cancel;
        }
    }

    /// <summary>Opens the Schema panel.</summary>
    public class SchemaPanelCommand : Command
    {
        public override string EnglishName => "SchemaPanel";

        protected override Result RunCommand(RhinoDoc doc, RunMode mode)
        {
            Panels.OpenPanel(typeof(SchemaPanel).GUID);
            return Result.Success;
        }
    }

    /// <summary>Opens the Schema panel on AI renders of the viewport.</summary>
    public class SchemaRender : Command
    {
        public override string EnglishName => "SchemaRender";

        protected override Result RunCommand(RhinoDoc doc, RunMode mode)
        {
            var id = typeof(SchemaPanel).GUID;
            Panels.OpenPanel(id);
            (Panels.GetPanel<SchemaPanel>(doc))?.ShowRender();
            return Result.Success;
        }
    }

    /// <summary>Opens this file's board in the browser.</summary>
    public class SchemaOpenBoard : Command
    {
        public override string EnglishName => "SchemaOpenBoard";

        protected override Result RunCommand(RhinoDoc doc, RunMode mode)
        {
            return Session.Try(() => Actions.OpenBoard(doc)) ? Result.Success : Result.Failure;
        }
    }
}
