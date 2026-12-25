using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Linq;
using Rhino;
using Rhino.Display;
using Rhino.DocObjects;
using Rhino.FileIO;
using Rhino.Geometry;
using SchemaRhino.Core;

namespace SchemaRhino
{
    /// <summary>Taking things out of Rhino for a board: a picture of a viewport, its camera, and a model file.</summary>
    public static class Capture
    {
        /// <summary>The largest model Schema takes (its MODEL_MAX_BYTES).</summary>
        public const long ModelMaxBytes = 50L * 1024 * 1024;

        /// <summary>
        /// A PNG of the viewport as it is drawn now, without grid and axes, at most `maxWidth` wide. With `transparent`,
        /// the background is left out, as Schema shows models.
        /// </summary>
        public static byte[] ViewPng(RhinoView view, int maxWidth, bool transparent)
        {
            var size = view.ActiveViewport.Size;
            if (size.Width < 1 || size.Height < 1) throw new SchemaException("That viewport has no size to take a picture of.", 0);
            var k = Math.Min(2.0, (double)maxWidth / size.Width);
            var capture = new ViewCapture
            {
                Width = Math.Max(1, (int)Math.Round(size.Width * k)),
                Height = Math.Max(1, (int)Math.Round(size.Height * k)),
                ScaleScreenItems = false,
                DrawAxes = false,
                DrawGrid = false,
                DrawGridAxes = false,
                TransparentBackground = transparent,
            };
            using (var bitmap = capture.CaptureToBitmap(view))
            {
                if (bitmap == null) throw new SchemaException("Rhino couldn't take a picture of that viewport.", 0);
                return Png(bitmap);
            }
        }

        static byte[] Png(Bitmap bitmap)
        {
            using (var ms = new MemoryStream())
            {
                bitmap.Save(ms, ImageFormat.Png);
                return ms.ToArray();
            }
        }

        /// <summary>"16:9" and the like: the listed shape closest to the viewport's, for the render service.</summary>
        public static string Aspect(RhinoView view)
        {
            var size = view.ActiveViewport.Size;
            var ratio = size.Height > 0 ? (double)size.Width / size.Height : 1;
            var shapes = new[] { "1:1", "4:3", "3:2", "16:9", "21:9", "3:4", "2:3", "9:16" };
            return shapes.OrderBy(s =>
            {
                var p = s.Split(':');
                return Math.Abs(Math.Log(ratio / (double.Parse(p[0], CultureInfo.InvariantCulture) / double.Parse(p[1], CultureInfo.InvariantCulture))));
            }).First();
        }

        /// <summary>
        /// The viewport's camera as Schema's model viewer keeps views, so the model opens there the way it looks here.
        /// The viewer draws Rhino files with Y up: a Rhino point (x, y, z) is at (x, z, -y) there.
        /// </summary>
        public static string ViewJson(RhinoViewport vp)
        {
            var view = new Dictionary<string, object>
            {
                ["position"] = Point(vp.CameraLocation),
                ["target"] = Point(vp.CameraTarget),
                ["up"] = "z",
            };
            if (vp.IsParallelProjection && vp.GetFrustum(out _, out _, out var bottom, out var top, out _, out _) && top - bottom > 0)
                view["parallel"] = top - bottom;
            var shading = Shading(vp.DisplayMode?.EnglishName);
            if (shading != null) view["shading"] = shading;
            return Json.Write(view);
        }

        static List<object> Point(Point3d p) => new List<object> { p.X, p.Z, -p.Y };

        /// <summary>Schema's name for a Rhino display mode; null for modes it has no match for.</summary>
        static string Shading(string mode)
        {
            switch ((mode ?? "").Replace("-", "").Replace(" ", "").ToLowerInvariant())
            {
                case "wireframe": return "wireframe";
                case "shaded": return "shaded";
                case "rendered": return "rendered";
                case "ghosted": return "ghosted";
                case "xray": return "xray";
                case "technical": return "technical";
                default: return null;
            }
        }

        public sealed class ModelFile
        {
            public byte[] Bytes;
            public List<string> Layers = new List<string>();
            public int Objects;
        }

        /// <summary>
        /// The selected objects (or, with nothing selected, everything that is shown) as a Rhino file a browser can draw.
        /// Surfaces and solids are only drawn from their render meshes, so the ones that have none get them first; the
        /// file is saved without preview picture and bitmaps to keep it small.
        /// </summary>
        public static ModelFile Model(RhinoDoc doc)
        {
            var selected = doc.Objects.GetSelectedObjects(false, false).ToList();
            var selectedOnly = selected.Count > 0;
            var objects = selectedOnly ? selected : doc.Objects.GetObjectList(new ObjectEnumeratorSettings { HiddenObjects = false, LockedObjects = true, NormalObjects = true, DeletedObjects = false, IncludeLights = false, IncludeGrips = false }).ToList();
            if (objects.Count == 0) throw new SchemaException("There is nothing to send: the model is empty.", 0);

            var drawable = 0;
            foreach (var obj in objects)
            {
                if (obj.Geometry is Mesh || obj.Geometry is PointCloud || obj.Geometry is Curve || obj.Geometry is InstanceReferenceGeometry) { drawable++; continue; }
                if (!obj.IsMeshable(MeshType.Render)) continue;
                if (obj.MeshCount(MeshType.Render, obj.GetRenderMeshParameters()) == 0) obj.CreateMeshes(MeshType.Render, obj.GetRenderMeshParameters(), false);
                drawable++;
            }
            if (drawable == 0) throw new SchemaException("None of those objects can be shown in 3D on a board.", 0);

            var path = Path.Combine(Path.GetTempPath(), "schema-" + Guid.NewGuid().ToString("N") + ".3dm");
            try
            {
                var options = new FileWriteOptions
                {
                    WriteSelectedObjectsOnly = selectedOnly,
                    SuppressDialogBoxes = true,
                    SuppressAllInput = true,
                    IncludeRenderMeshes = true,
                    IncludePreviewImage = false,
                    IncludeBitmapTable = false,
                    IncludeHistory = false,
                    UpdateDocumentPath = false,
                };
                if (!doc.WriteFile(path, options) || !File.Exists(path)) throw new SchemaException("Rhino couldn't save the model to send it.", 0);
                var length = new FileInfo(path).Length;
                if (length > ModelMaxBytes)
                    throw new SchemaException("The model is " + Math.Ceiling(length / 1024.0 / 1024.0).ToString(CultureInfo.InvariantCulture)
                        + " MB and boards take up to 50 MB. Select the objects the board needs and send only those.", 413);
                var layers = objects.Select(o => o.Attributes.LayerIndex).Distinct().Select(i => doc.Layers.FindIndex(i)).Where(l => l != null)
                    .Select(l => (l.FullPath ?? l.Name ?? "").Replace("::", " › ")).Where(n => n.Length > 0).Distinct().Take(500).ToList();
                return new ModelFile { Bytes = File.ReadAllBytes(path), Layers = layers, Objects = objects.Count };
            }
            finally
            {
                try { File.Delete(path); } catch { }
            }
        }
    }
}
