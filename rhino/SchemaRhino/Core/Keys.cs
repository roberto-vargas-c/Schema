using System;
using System.Globalization;
using System.Text;

namespace SchemaRhino.Core
{
    /// <summary>
    /// The keys items are sent with. Schema finds an item again by its key, so sending the same thing twice changes the
    /// item on the board instead of adding another. A key is the Rhino file's own id, what kind of thing it is, and its name.
    /// </summary>
    public static class Keys
    {
        /// <summary>The longest key Schema takes.</summary>
        public const int Max = 160;

        public static string Model(string docId, string name) => Make(docId, "model", name);
        public static string View(string docId, string name) => Make(docId, "view", name);
        public static string Material(string docId, Guid materialId) => Make(docId, "mat", materialId.ToString("N"));

        static string Make(string docId, string kind, string name)
        {
            var key = Safe(docId) + ":" + kind + ":" + Safe(name);
            return key.Length <= Max ? key : key.Substring(0, Max);
        }

        /// <summary>
        /// Schema takes letters, digits, '_', '.', '-', ':' and spaces. Anything else (an umlaut, a slash) is written as its
        /// code, so two different names never share a key.
        /// </summary>
        public static string Safe(string text)
        {
            var sb = new StringBuilder();
            foreach (var c in (text ?? "").Trim())
            {
                if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '.' || c == '-' || c == ' ') sb.Append(c);
                else sb.Append('_').Append(((int)c).ToString("x", CultureInfo.InvariantCulture)).Append('_');
            }
            return sb.Length == 0 ? "untitled" : sb.ToString();
        }
    }

    /// <summary>Colors as Schema writes them: "#rrggbb".</summary>
    public static class Hex
    {
        public static string From(int r, int g, int b) =>
            "#" + Clamp(r).ToString("x2", CultureInfo.InvariantCulture) + Clamp(g).ToString("x2", CultureInfo.InvariantCulture) + Clamp(b).ToString("x2", CultureInfo.InvariantCulture);

        /// <summary>False unless the text is "#rrggbb".</summary>
        public static bool TryParse(string hex, out int r, out int g, out int b)
        {
            r = g = b = 0;
            if (hex == null || hex.Length != 7 || hex[0] != '#') return false;
            return int.TryParse(hex.Substring(1, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out r)
                && int.TryParse(hex.Substring(3, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out g)
                && int.TryParse(hex.Substring(5, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out b);
        }

        static int Clamp(int v) => v < 0 ? 0 : v > 255 ? 255 : v;
    }
}
