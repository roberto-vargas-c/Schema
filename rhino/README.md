# Schema for Rhino

A plug-in for Rhino 8 and Rhino 9 (Windows and Mac) that connects a Rhino file to a Schema board.

| In Rhino | What it does |
| --- | --- |
| `SchemaConnect` | Connects Rhino to your Schema account. Your browser opens Schema's "Connect Rhino to your Schema account?" page; choose Allow. |
| `SchemaBoard` | Chooses the board this Rhino file sends to (or makes a new one). The choice is saved in the file. |
| `SchemaSend` | Sends the selected objects, or the whole model when nothing is selected, as a 3D model. Sent again under the same name, the model on the board is brought up to date where it is. |
| `SchemaSendView` | Sends a picture of the active viewport. With `AIRender=Yes` it also puts an AI image node next to it on the board, holding what the render should show. |
| `SchemaRender` | Opens the panel on AI renders: describe the render, pick a look, and the active viewport is rendered. The result can be added to the board or saved. |
| `SchemaMaterials` | `FromBoard` makes a Rhino material for every swatch on the board (its picture becomes the texture). `ToBoard` puts Rhino's materials on the board as swatches. |
| `SchemaPanel` | Opens the Schema panel: everything above as buttons, and the board itself in a tab beside the model. |
| `SchemaOpenBoard` | Opens the board in the browser. |
| `SchemaDisconnect` | Forgets the account on this computer. To end the connection for good, disconnect Rhino on your Schema profile page. |

## Installing

`rhino/pack.sh` builds two packages in `rhino/dist`:

- `schematrace-<version>-rh8_0-any.yak` for Rhino 8
- `schematrace-<version>-rh9_0-any.yak` for Rhino 9

Schema offers them on the profile page, under Connected apps (they are served from `public/downloads`, where
`pack.sh` copies them). Drag the one for your Rhino onto a Rhino window and restart Rhino. To offer it in Rhino's own package manager
(`PackageManager` command) instead, publish the files with McNeel's `yak push`, signed in with a Rhino account.

## How it works

- **Connecting** uses the same app connection as Keystone's "Send to Schema" (`src/lib/apps.ts`), as a desktop app: the
  plug-in listens on `http://127.0.0.1:<port>/schema/callback` while you allow it in the browser, and proves the
  one-time code is its own with PKCE. The token is kept in Rhino's settings for this plug-in, in your user profile.
- **Sending again updates in place.** A Rhino file gets an id of its own the first time something is sent from it
  (saved in the file), and everything is sent with a key made of that id, what it is and its name. Schema finds the
  item with that key and changes it instead of adding another (`src/lib/board/rhino.ts`).
- **Models** are saved with their render meshes (surfaces that have none get them first), without preview picture
  and bitmaps, because the board's viewer draws Rhino files from their meshes. Boards take models up to 50 MB.
- **AI renders** are made by Schema's own render service and count like the renders you make on the board.
- **The Board tab** shows the board's page inside Rhino. It asks you to sign in the first time and keeps that
  sign-in for itself. Signing in with Google may be refused inside an embedded page; use a password there, or
  "Open in browser".

The routes the plug-in calls are in `src/app/api/apps/boards/[id]/` (`models`, `views`, `materials`, `render`).

## Building

The .NET SDK 8 or newer is all it takes; Rhino isn't needed to build.

```
dotnet build rhino/SchemaRhino -c Release                  # for Rhino 8 (.NET 7 and .NET Framework 4.8)
dotnet build rhino/SchemaRhino -c Release -p:RhinoMajor=9  # for Rhino 9 (.NET 8 and .NET Framework 4.8)
dotnet test rhino/SchemaRhino.Tests                        # the part that doesn't need Rhino
```

`SchemaRhino/Core` talks to Schema and knows nothing about Rhino; it is what the tests cover. The rest (commands, the
panel, taking pictures and model files out of Rhino) can only be tried inside Rhino: load
`rhino/build/bin/rh8/SchemaRhino/Release/net7.0/SchemaRhino.rhp` with `PlugInManager`, or install a package.
For a Schema running on your own computer, `SchemaConnect` in a script (`-SchemaConnect`) asks for its address.
