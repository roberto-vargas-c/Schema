using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Rhino;
using Rhino.DocObjects;
using SchemaRhino.Core;

namespace SchemaRhino
{
    /// <summary>
    /// Materials both ways: the swatches of a material board become Rhino materials (their picture as the texture), and
    /// Rhino's materials become swatches on a board. A Rhino material made from a swatch remembers the board and the
    /// swatch's code, so bringing the board in again changes it instead of making another.
    /// </summary>
    public static class Materials
    {
        const string BoardKey = "schema:board", CodeKey = "schema:code", FinishKey = "schema:finish", SupplierKey = "schema:supplier", CostKey = "schema:cost";
        /// <summary>The most materials Schema takes at once.</summary>
        const int Max = 60;
        /// <summary>The largest texture sent with a material.</summary>
        const long TextureMax = 6L * 1024 * 1024;

        /// <summary>Makes (or brings up to date) a Rhino material for every swatch on the board.</summary>
        public static void FromBoard(RhinoDoc doc)
        {
            var client = Session.Client();
            var board = Actions.BoardFor(doc);
            if (board == null) throw new OperationCanceledException();
            var list = Session.Run("Reading the materials on “" + board.Title + "”", cancel => client.MaterialsAsync(board.Id, cancel));
            if (list.Count == 0) throw new SchemaException("“" + board.Title + "” has no material swatches yet. Add some with Plug-ins → Material board.", 0);

            var pictures = Session.Run("Fetching " + list.Count + " material pictures", async cancel =>
            {
                var found = new Dictionary<string, byte[]>();
                foreach (var m in list)
                {
                    if (m.Picture.Length == 0 || !client.IsOwn(m.Picture)) continue;
                    try { found[m.Code] = await client.DownloadAsync(m.Picture, cancel).ConfigureAwait(false); }
                    catch (SchemaException) { /* the material comes with its color alone */ }
                }
                return found;
            });

            var folder = TextureFolder(doc);
            int made = 0, changed = 0;
            var undo = doc.BeginUndoRecord("Schema materials");
            try
            {
                foreach (var m in list)
                {
                    var existing = doc.Materials.FirstOrDefault(x => !x.IsDeleted && x.GetUserString(BoardKey) == board.Id && x.GetUserString(CodeKey) == m.Code);
                    var material = existing ?? new Material();
                    material.Name = (m.Code + " " + m.Name).Trim();
                    if (Hex.TryParse(m.Color, out var r, out var g, out var b)) material.DiffuseColor = Color.FromArgb(r, g, b);
                    material.SetUserString(BoardKey, board.Id);
                    material.SetUserString(CodeKey, m.Code);
                    material.SetUserString(FinishKey, m.Finish);
                    material.SetUserString(SupplierKey, m.Supplier);
                    material.SetUserString(CostKey, m.Cost.HasValue ? m.Cost.Value.ToString(System.Globalization.CultureInfo.InvariantCulture) : "");
                    if (pictures.TryGetValue(m.Code, out var bytes))
                    {
                        var path = SaveTexture(folder, m.Code, bytes);
                        if (path != null) material.SetBitmapTexture(path);
                    }
                    if (existing != null) { existing.CommitChanges(); changed++; }
                    else if (doc.Materials.Add(material) >= 0) made++;
                }
            }
            finally
            {
                doc.EndUndoRecord(undo);
            }
            doc.Views.Redraw();
            RhinoApp.WriteLine("Schema: " + made + " new and " + changed + " updated materials from “" + board.Title + "”. They are in the Materials panel.");
        }

        /// <summary>Sends Rhino's materials (those of the selected objects, or all of them) to the board as swatches.</summary>
        public static void ToBoard(RhinoDoc doc)
        {
            var client = Session.Client();
            var board = Actions.BoardFor(doc);
            if (board == null) throw new OperationCanceledException();
            var selected = doc.Objects.GetSelectedObjects(false, false).ToList();
            var source = selected.Count > 0
                ? selected.Select(o => o.GetMaterial(true)).Where(m => m != null && m.Index >= 0)
                : doc.Materials.Where(m => !m.IsDeleted);
            // Materials that came from this board are already on it.
            var materials = source.Where(m => m.GetUserString(BoardKey) != board.Id).GroupBy(m => m.Id).Select(g => g.First()).ToList();
            if (materials.Count == 0) throw new SchemaException(selected.Count > 0 ? "The selected objects have no materials of their own to send." : "This file has no materials to send.", 0);
            if (materials.Count > Max)
            {
                RhinoApp.WriteLine("Schema: sending the first " + Max + " of " + materials.Count + " materials. Select objects to send only theirs.");
                materials = materials.Take(Max).ToList();
            }
            var docId = DocLink.DocId(doc);
            var uploads = materials.Select((m, i) => new MaterialUpload
            {
                Key = Keys.Material(docId, m.Id),
                Name = string.IsNullOrWhiteSpace(m.Name) ? "Material " + (i + 1) : m.Name.Trim(),
                Color = Hex.From(m.DiffuseColor.R, m.DiffuseColor.G, m.DiffuseColor.B),
                Finish = m.GetUserString(FinishKey) ?? "",
                Texture = Texture(m),
            }).ToList();
            var name = DocLink.DocName(doc);
            var result = Session.Run("Sending " + uploads.Count + " materials to Schema", cancel => client.SendMaterialsAsync(board.Id, uploads, "Materials · " + name, name, cancel));
            RhinoApp.WriteLine("Schema: " + result.Added + " new and " + result.Updated + " updated materials on “" + board.Title + "”: " + result.Url);
        }

        /// <summary>The material's color texture as PNG, JPEG or WebP bytes; null when it has none or it is too big.</summary>
        static byte[] Texture(Material m)
        {
            try
            {
                var texture = m.GetBitmapTexture();
                var path = texture?.FileReference?.FullPath;
                if (string.IsNullOrEmpty(path) || !File.Exists(path)) return null;
                var ext = Path.GetExtension(path).ToLowerInvariant();
                if (ext == ".png" || ext == ".jpg" || ext == ".jpeg" || ext == ".webp")
                    return new FileInfo(path).Length <= TextureMax ? File.ReadAllBytes(path) : null;
                // another format (TIFF, BMP…): as PNG
                using (var bitmap = new Eto.Drawing.Bitmap(path))
                {
                    var png = bitmap.ToByteArray(Eto.Drawing.ImageFormat.Png);
                    return png.LongLength <= TextureMax ? png : null;
                }
            }
            catch
            {
                return null;
            }
        }

        /// <summary>Where the pictures of board materials are kept: beside the Rhino file once it is saved, else with the person's documents.</summary>
        static string TextureFolder(RhinoDoc doc)
        {
            var dir = string.IsNullOrEmpty(doc.Path) ? null : Path.GetDirectoryName(doc.Path);
            if (string.IsNullOrEmpty(dir)) dir = Path.Combine(System.Environment.GetFolderPath(System.Environment.SpecialFolder.MyDocuments), "Schema");
            var folder = Path.Combine(dir, "Schema textures");
            Directory.CreateDirectory(folder);
            return folder;
        }

        /// <summary>
        /// Saves a swatch's picture where Rhino can use it as a texture. PNG and JPEG are saved as they are; anything
        /// else (boards keep many pictures as WebP) is saved again as PNG. Null when the picture can't be read here.
        /// </summary>
        static string SaveTexture(string folder, string code, byte[] bytes)
        {
            try
            {
                var type = SchemaClient.PictureType(bytes);
                var name = Keys.Safe(code);
                if (type == "image/jpeg" || (bytes.Length > 4 && bytes[0] == 0x89 && bytes[1] == 'P'))
                {
                    var path = Path.Combine(folder, name + (type == "image/jpeg" ? ".jpg" : ".png"));
                    File.WriteAllBytes(path, bytes);
                    return path;
                }
                using (var bitmap = new Eto.Drawing.Bitmap(bytes))
                {
                    var path = Path.Combine(folder, name + ".png");
                    bitmap.Save(path, Eto.Drawing.ImageFormat.Png);
                    return path;
                }
            }
            catch
            {
                return null;
            }
        }
    }
}
