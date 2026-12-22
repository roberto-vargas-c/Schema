// 3D models on the board (the viewer, adding a model, and the files it can't read), in German and Spanish.
import type { Catalog } from "./index";

export const MODELS: Catalog = {
  "3D model": ["3D-Modell", "Modelo 3D"],
  "Open in 3D": ["In 3D öffnen", "Abrir en 3D"],
  "Turn, zoom and switch layers (double-click)": ["Drehen, zoomen und Ebenen umschalten (Doppelklick)", "Girar, acercar y cambiar capas (doble clic)"],
  "Images, PDFs, videos and 3D models": ["Bilder, PDFs, Videos und 3D-Modelle", "Imágenes, PDF, vídeos y modelos 3D"],
  "3D model: Rhino, glTF, OBJ, FBX, IFC, STL…": ["3D-Modell: Rhino, glTF, OBJ, FBX, IFC, STL …", "Modelo 3D: Rhino, glTF, OBJ, FBX, IFC, STL…"],
  "Reading 3D model{tag}…": ["3D-Modell{tag} wird gelesen …", "Leyendo el modelo 3D{tag}…"],
  "Uploading 3D model{tag}…": ["3D-Modell{tag} wird hochgeladen …", "Subiendo el modelo 3D{tag}…"],
  "“{name}” is {size}. 3D models can be up to {limit} MB here: export only the layers the board needs, or save the model as .glb, which is much smaller.": [
    "„{name}“ ist {size} groß. 3D-Modelle dürfen hier bis zu {limit} MB haben: Exportieren Sie nur die Ebenen, die das Board braucht, oder speichern Sie das Modell als .glb, das ist deutlich kleiner.",
    "«{name}» ocupa {size}. Aquí los modelos 3D pueden tener hasta {limit} MB: exporta solo las capas que necesita el tablero, o guarda el modelo como .glb, que ocupa mucho menos.",
  ],
  "Couldn't save the view: {reason}": ["Die Ansicht konnte nicht gespeichert werden: {reason}", "No se pudo guardar la vista: {reason}"],
  "Picture added next to the model": ["Bild neben dem Modell eingefügt", "Imagen añadida junto al modelo"],
  "Couldn't add the picture: {reason}": ["Das Bild konnte nicht eingefügt werden: {reason}", "No se pudo añadir la imagen: {reason}"],
  "Back to the board": ["Zurück zum Board", "Volver al tablero"],
  "Full screen": ["Vollbild", "Pantalla completa"],
  "The model file couldn't be downloaded ({status}).": ["Die Modelldatei konnte nicht geladen werden ({status}).", "No se pudo descargar el archivo del modelo ({status})."],
  "This model can't be shown.": ["Dieses Modell kann nicht angezeigt werden.", "Este modelo no se puede mostrar."],
  "Downloading the model… {pct}%": ["Modell wird geladen … {pct} %", "Descargando el modelo… {pct} %"],
  "Reading the model…": ["Modell wird gelesen …", "Leyendo el modelo…"],
  "One finger turns · two fingers zoom and move": ["Ein Finger dreht · zwei Finger zoomen und verschieben", "Un dedo gira · dos dedos acercan y mueven"],
  "Right-drag to turn · with Shift to move · with Ctrl, or scroll, to zoom": ["Rechtsziehen dreht · mit Umschalt verschieben · mit Strg oder Scrollen zoomen", "Arrastra con el botón derecho para girar · con Mayús para mover · con Ctrl o la rueda para acercar"],
  "Viewport": ["Ansichtsfenster", "Vista"],
  "Perspective, Top, Front or Right": ["Perspektive, Draufsicht, Front oder Rechts", "Perspectiva, Superior, Frontal o Derecha"],
  "Perspective": ["Perspektive", "Perspectiva"],
  "Top": ["Draufsicht", "Superior"],
  "Front": ["Front", "Frontal"],
  "Right": ["Rechts", "Derecha"],
  "Parallel": ["Parallel", "Paralela"],
  "Display mode": ["Anzeigemodus", "Modo de visualización"],
  "How the model is drawn: wireframe, shaded, rendered…": ["Wie das Modell gezeichnet wird: Drahtgitter, schattiert, gerendert …", "Cómo se dibuja el modelo: alámbrico, sombreado, renderizado…"],
  "Wireframe": ["Drahtgitter", "Alámbrico"],
  "Shaded": ["Schattiert", "Sombreado"],
  "Rendered": ["Gerendert", "Renderizado"],
  "Ghosted": ["Semitransparent", "Semitransparente"],
  "X-Ray": ["Röntgen", "Rayos X"],
  "Technical": ["Technisch", "Técnico"],
  "Zoom extents": ["Zoom Alles", "Zoom extensión"],
  "Show the whole model (Ctrl+Shift+E)": ["Das ganze Modell zeigen (Strg+Umschalt+E)", "Mostrar todo el modelo (Ctrl+Mayús+E)"],
  "Show and hide layers": ["Ebenen ein- und ausblenden", "Mostrar y ocultar capas"],
  "Layers": ["Ebenen", "Capas"],
  "Back to the saved view": ["Zurück zur gespeicherten Ansicht", "Volver a la vista guardada"],
  "Reset view": ["Ansicht zurücksetzen", "Restablecer vista"],
  "Lying on its side? Switch between Z up and Y up": ["Liegt es auf der Seite? Zwischen Z oben und Y oben wechseln", "¿Está tumbado? Cambia entre Z arriba e Y arriba"],
  "Turn upright": ["Aufrichten", "Poner de pie"],
  "Put a picture of this view on the board, next to the model": ["Ein Bild dieser Ansicht neben dem Modell auf das Board legen", "Poner una imagen de esta vista en el tablero, junto al modelo"],
  "Take picture": ["Bild aufnehmen", "Tomar imagen"],
  "Added": ["Eingefügt", "Añadida"],
  "Use this view and these layers as the model's picture on the board": ["Diese Ansicht und diese Ebenen als Bild des Modells auf dem Board verwenden", "Usar esta vista y estas capas como imagen del modelo en el tablero"],
  "Set as cover": ["Als Titelbild festlegen", "Usar como portada"],
  "Saved": ["Gespeichert", "Guardado"],
  "Show all": ["Alle einblenden", "Mostrar todas"],
  "Hide all": ["Alle ausblenden", "Ocultar todas"],

  // Files that can't be drawn (ModelError in model3d/loaders.ts).
  "This glTF file can't be read.": ["Diese glTF-Datei kann nicht gelesen werden.", "Este archivo glTF no se puede leer."],
  "This .gltf file needs other files (a .bin, textures) that didn't come with it. Export the model as .glb, which keeps everything in one file.": [
    "Diese .gltf-Datei braucht weitere Dateien (eine .bin, Texturen), die nicht mitgekommen sind. Exportieren Sie das Modell als .glb, dann steckt alles in einer Datei.",
    "Este archivo .gltf necesita otros archivos (un .bin, texturas) que no han venido con él. Exporta el modelo como .glb, que lo guarda todo en un solo archivo.",
  ],
  "This Collada file can't be read.": ["Diese Collada-Datei kann nicht gelesen werden.", "Este archivo Collada no se puede leer."],
  "This Rhino file can't be read.": ["Diese Rhino-Datei kann nicht gelesen werden.", "Este archivo de Rhino no se puede leer."],
  "This IFC file can't be read.": ["Diese IFC-Datei kann nicht gelesen werden.", "Este archivo IFC no se puede leer."],
  "This Rhino file has nothing to draw: its surfaces were saved without their render meshes. Open it in Rhino, switch a viewport to Shaded, and save it again (not with Save Small).": [
    "Diese Rhino-Datei enthält nichts Darstellbares: Ihre Flächen wurden ohne Rendernetze gespeichert. Öffnen Sie sie in Rhino, stellen Sie ein Ansichtsfenster auf „Schattiert“ und speichern Sie erneut (nicht mit „Klein speichern“).",
    "Este archivo de Rhino no tiene nada que dibujar: sus superficies se guardaron sin las mallas de renderizado. Ábrelo en Rhino, pon una vista en Sombreado y guárdalo de nuevo (no con Guardar pequeño).",
  ],
  "This file has no 3D geometry to draw.": ["Diese Datei enthält keine 3D-Geometrie zum Darstellen.", "Este archivo no tiene geometría 3D que dibujar."],

  // 3D and CAD formats no browser reads (UNREADABLE in board/models.ts).
  "SketchUp files can't be read in a browser. In SketchUp, export the model as glTF (.glb), Collada (.dae), OBJ or IFC and add that.": [
    "SketchUp-Dateien können im Browser nicht gelesen werden. Exportieren Sie das Modell in SketchUp als glTF (.glb), Collada (.dae), OBJ oder IFC und fügen Sie diese Datei hinzu.",
    "Los archivos de SketchUp no se pueden leer en un navegador. En SketchUp, exporta el modelo como glTF (.glb), Collada (.dae), OBJ o IFC y añade ese archivo.",
  ],
  "Revit files can't be read in a browser. In Revit, export the model as IFC or FBX and add that.": [
    "Revit-Dateien können im Browser nicht gelesen werden. Exportieren Sie das Modell in Revit als IFC oder FBX und fügen Sie diese Datei hinzu.",
    "Los archivos de Revit no se pueden leer en un navegador. En Revit, exporta el modelo como IFC o FBX y añade ese archivo.",
  ],
  "Archicad files can't be read in a browser. In Archicad, save the model as IFC and add that.": [
    "Archicad-Dateien können im Browser nicht gelesen werden. Speichern Sie das Modell in Archicad als IFC und fügen Sie diese Datei hinzu.",
    "Los archivos de Archicad no se pueden leer en un navegador. En Archicad, guarda el modelo como IFC y añade ese archivo.",
  ],
  "DWG files can't be shown in 3D here. Open the drawing in Rhino or your CAD program and save it as 3DM, OBJ or FBX, or add a PDF of the sheet.": [
    "DWG-Dateien können hier nicht in 3D gezeigt werden. Öffnen Sie die Zeichnung in Rhino oder Ihrem CAD-Programm und speichern Sie sie als 3DM, OBJ oder FBX, oder fügen Sie ein PDF des Blatts hinzu.",
    "Los archivos DWG no se pueden mostrar aquí en 3D. Abre el dibujo en Rhino o en tu programa de CAD y guárdalo como 3DM, OBJ o FBX, o añade un PDF de la lámina.",
  ],
  "DXF files can't be shown in 3D here. Open the drawing in Rhino or your CAD program and save it as 3DM, OBJ or FBX, or add a PDF of the sheet.": [
    "DXF-Dateien können hier nicht in 3D gezeigt werden. Öffnen Sie die Zeichnung in Rhino oder Ihrem CAD-Programm und speichern Sie sie als 3DM, OBJ oder FBX, oder fügen Sie ein PDF des Blatts hinzu.",
    "Los archivos DXF no se pueden mostrar aquí en 3D. Abre el dibujo en Rhino o en tu programa de CAD y guárdalo como 3DM, OBJ o FBX, o añade un PDF de la lámina.",
  ],
  "Blender files can't be read in a browser. In Blender, export the model as glTF (.glb) and add that.": [
    "Blender-Dateien können im Browser nicht gelesen werden. Exportieren Sie das Modell in Blender als glTF (.glb) und fügen Sie diese Datei hinzu.",
    "Los archivos de Blender no se pueden leer en un navegador. En Blender, exporta el modelo como glTF (.glb) y añade ese archivo.",
  ],
  "3ds Max files can't be read in a browser. In 3ds Max, export the model as FBX or OBJ and add that.": [
    "3ds-Max-Dateien können im Browser nicht gelesen werden. Exportieren Sie das Modell in 3ds Max als FBX oder OBJ und fügen Sie diese Datei hinzu.",
    "Los archivos de 3ds Max no se pueden leer en un navegador. En 3ds Max, exporta el modelo como FBX u OBJ y añade ese archivo.",
  ],
  "Cinema 4D files can't be read in a browser. Export the model as FBX or glTF (.glb) and add that.": [
    "Cinema-4D-Dateien können im Browser nicht gelesen werden. Exportieren Sie das Modell als FBX oder glTF (.glb) und fügen Sie diese Datei hinzu.",
    "Los archivos de Cinema 4D no se pueden leer en un navegador. Exporta el modelo como FBX o glTF (.glb) y añade ese archivo.",
  ],
  "STEP files can't be read in a browser. Open the model in Rhino and save it as 3DM, or export it as OBJ or STL.": [
    "STEP-Dateien können im Browser nicht gelesen werden. Öffnen Sie das Modell in Rhino und speichern Sie es als 3DM, oder exportieren Sie es als OBJ oder STL.",
    "Los archivos STEP no se pueden leer en un navegador. Abre el modelo en Rhino y guárdalo como 3DM, o expórtalo como OBJ o STL.",
  ],
  "IGES files can't be read in a browser. Open the model in Rhino and save it as 3DM, or export it as OBJ or STL.": [
    "IGES-Dateien können im Browser nicht gelesen werden. Öffnen Sie das Modell in Rhino und speichern Sie es als 3DM, oder exportieren Sie es als OBJ oder STL.",
    "Los archivos IGES no se pueden leer en un navegador. Abre el modelo en Rhino y guárdalo como 3DM, o expórtalo como OBJ o STL.",
  ],
  "USDZ files can't be read here. Export the model as glTF (.glb) and add that.": [
    "USDZ-Dateien können hier nicht gelesen werden. Exportieren Sie das Modell als glTF (.glb) und fügen Sie diese Datei hinzu.",
    "Los archivos USDZ no se pueden leer aquí. Exporta el modelo como glTF (.glb) y añade ese archivo.",
  ],
};
