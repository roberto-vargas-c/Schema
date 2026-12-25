using System;
using System.IO;
using Rhino;
using SchemaRhino.Core;

namespace SchemaRhino
{
    /// <summary>
    /// What a Rhino file remembers about Schema, saved inside the file: an id of its own (so what it sends is found again
    /// after the file is renamed or moved) and the board it sends to.
    /// </summary>
    public static class DocLink
    {
        const string Section = "Schema";

        /// <summary>The file's own id, made the first time something is sent from it.</summary>
        public static string DocId(RhinoDoc doc)
        {
            var id = doc.Strings.GetValue(Section, "DocId");
            if (string.IsNullOrEmpty(id))
            {
                id = Guid.NewGuid().ToString("N");
                doc.Strings.SetString(Section, "DocId", id);
            }
            return id;
        }

        /// <summary>The file's name without ".3dm"; "Untitled" before it is saved.</summary>
        public static string DocName(RhinoDoc doc)
        {
            var name = string.IsNullOrEmpty(doc.Name) ? "" : Path.GetFileNameWithoutExtension(doc.Name);
            return string.IsNullOrEmpty(name) ? "Untitled" : name;
        }

        /// <summary>The board this file sends to: its own, or else the one used last. Null when there is none yet.</summary>
        public static BoardRef Board(RhinoDoc doc)
        {
            var id = doc.Strings.GetValue(Section, "BoardId");
            if (!string.IsNullOrEmpty(id)) return new BoardRef { Id = id, Title = doc.Strings.GetValue(Section, "BoardTitle") ?? "" };
            var plugin = SchemaPlugIn.Instance;
            return plugin.LastBoardId.Length > 0 ? new BoardRef { Id = plugin.LastBoardId, Title = plugin.LastBoardTitle } : null;
        }

        public static void SetBoard(RhinoDoc doc, BoardRef board)
        {
            doc.Strings.SetString(Section, "BoardId", board.Id);
            doc.Strings.SetString(Section, "BoardTitle", board.Title);
            var plugin = SchemaPlugIn.Instance;
            plugin.LastBoardId = board.Id;
            plugin.LastBoardTitle = board.Title;
            plugin.Save();
            plugin.RaiseChanged();
        }
    }
}
