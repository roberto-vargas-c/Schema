// A small JSON reader and writer. Rhino loads every plug-in into one process, so this one brings no JSON library of its
// own that could clash with another plug-in's copy.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace SchemaRhino.Core
{
    /// <summary>Reads JSON into dictionaries, lists, strings, doubles, bools and null, and writes them back.</summary>
    public static class Json
    {
        public static object Parse(string text)
        {
            var r = new Reader(text ?? "");
            r.Space();
            var value = r.Value(0);
            r.Space();
            if (!r.End) throw new FormatException("Unexpected text after the JSON value");
            return value;
        }

        /// <summary>The value as an object, or an empty one when it is something else.</summary>
        public static Dictionary<string, object> Obj(object v) => v as Dictionary<string, object> ?? new Dictionary<string, object>();
        public static Dictionary<string, object> Obj(object v, string key) => Obj(Get(v, key));
        public static List<object> List(object v, string key) => Get(v, key) as List<object> ?? new List<object>();
        public static string Str(object v, string key) => Get(v, key) as string ?? "";
        public static double? Num(object v, string key) => Get(v, key) is double d ? d : (double?)null;
        public static bool Bool(object v, string key) => Get(v, key) is bool b && b;

        static object Get(object v, string key) => v is Dictionary<string, object> o && o.TryGetValue(key, out var x) ? x : null;

        public static string Write(object value)
        {
            var sb = new StringBuilder();
            Write(sb, value);
            return sb.ToString();
        }

        static void Write(StringBuilder sb, object v)
        {
            switch (v)
            {
                case null: sb.Append("null"); break;
                case string s: WriteString(sb, s); break;
                case bool b: sb.Append(b ? "true" : "false"); break;
                case double d: sb.Append(double.IsNaN(d) || double.IsInfinity(d) ? "null" : d.ToString("R", CultureInfo.InvariantCulture)); break;
                case float f: Write(sb, (double)f); break;
                case int i: sb.Append(i.ToString(CultureInfo.InvariantCulture)); break;
                case long l: sb.Append(l.ToString(CultureInfo.InvariantCulture)); break;
                case IDictionary<string, object> o:
                {
                    sb.Append('{');
                    var first = true;
                    foreach (var kv in o)
                    {
                        if (!first) sb.Append(',');
                        first = false;
                        WriteString(sb, kv.Key);
                        sb.Append(':');
                        Write(sb, kv.Value);
                    }
                    sb.Append('}');
                    break;
                }
                case System.Collections.IEnumerable list:
                {
                    sb.Append('[');
                    var first = true;
                    foreach (var x in list)
                    {
                        if (!first) sb.Append(',');
                        first = false;
                        Write(sb, x);
                    }
                    sb.Append(']');
                    break;
                }
                default: throw new ArgumentException("Can't write " + v.GetType().Name + " as JSON");
            }
        }

        static void WriteString(StringBuilder sb, string s)
        {
            sb.Append('"');
            foreach (var c in s)
            {
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < 0x20) sb.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                        else sb.Append(c);
                        break;
                }
            }
            sb.Append('"');
        }

        sealed class Reader
        {
            readonly string s;
            int i;
            public Reader(string text) { s = text; }
            public bool End => i >= s.Length;

            public void Space() { while (i < s.Length && (s[i] == ' ' || s[i] == '\n' || s[i] == '\r' || s[i] == '\t')) i++; }

            FormatException Bad(string what) => new FormatException(what + " at character " + i);

            public object Value(int depth)
            {
                if (depth > 64) throw Bad("JSON nested too deeply");
                if (End) throw Bad("Unexpected end of JSON");
                var c = s[i];
                if (c == '{') return Object(depth);
                if (c == '[') return Array(depth);
                if (c == '"') return String();
                if (Word("true")) return true;
                if (Word("false")) return false;
                if (Word("null")) return null;
                return Number();
            }

            bool Word(string w)
            {
                if (string.CompareOrdinal(s, i, w, 0, w.Length) != 0) return false;
                i += w.Length;
                return true;
            }

            object Object(int depth)
            {
                var o = new Dictionary<string, object>();
                i++;
                Space();
                if (!End && s[i] == '}') { i++; return o; }
                while (true)
                {
                    Space();
                    if (End || s[i] != '"') throw Bad("Expected a name");
                    var key = String();
                    Space();
                    if (End || s[i] != ':') throw Bad("Expected ':'");
                    i++;
                    Space();
                    o[key] = Value(depth + 1);
                    Space();
                    if (End) throw Bad("Unexpected end of JSON");
                    if (s[i] == ',') { i++; continue; }
                    if (s[i] == '}') { i++; return o; }
                    throw Bad("Expected ',' or '}'");
                }
            }

            object Array(int depth)
            {
                var list = new List<object>();
                i++;
                Space();
                if (!End && s[i] == ']') { i++; return list; }
                while (true)
                {
                    Space();
                    list.Add(Value(depth + 1));
                    Space();
                    if (End) throw Bad("Unexpected end of JSON");
                    if (s[i] == ',') { i++; continue; }
                    if (s[i] == ']') { i++; return list; }
                    throw Bad("Expected ',' or ']'");
                }
            }

            string String()
            {
                var sb = new StringBuilder();
                i++;
                while (true)
                {
                    if (End) throw Bad("Unfinished string");
                    var c = s[i++];
                    if (c == '"') return sb.ToString();
                    if (c != '\\') { sb.Append(c); continue; }
                    if (End) throw Bad("Unfinished string");
                    var e = s[i++];
                    switch (e)
                    {
                        case 'n': sb.Append('\n'); break;
                        case 'r': sb.Append('\r'); break;
                        case 't': sb.Append('\t'); break;
                        case 'b': sb.Append('\b'); break;
                        case 'f': sb.Append('\f'); break;
                        case 'u':
                            if (i + 4 > s.Length || !int.TryParse(s.Substring(i, 4), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var code)) throw Bad("Bad \\u escape");
                            sb.Append((char)code);
                            i += 4;
                            break;
                        case '"': case '\\': case '/': sb.Append(e); break;
                        default: throw Bad("Bad escape");
                    }
                }
            }

            object Number()
            {
                var start = i;
                while (i < s.Length && (char.IsDigit(s[i]) || s[i] == '-' || s[i] == '+' || s[i] == '.' || s[i] == 'e' || s[i] == 'E')) i++;
                if (i == start || !double.TryParse(s.Substring(start, i - start), NumberStyles.Float, CultureInfo.InvariantCulture, out var d)) throw Bad("Unexpected character");
                return d;
            }
        }
    }
}
