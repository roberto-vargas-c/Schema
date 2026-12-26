using System;
using System.Threading;
using System.Threading.Tasks;
using Rhino;
using SchemaRhino.Core;

namespace SchemaRhino
{
    /// <summary>The connection to Schema, and how the plug-in waits for it without freezing Rhino.</summary>
    public static class Session
    {
        static bool busy;

        /// <summary>The client for the connected account. Throws SchemaException when Rhino isn't connected.</summary>
        public static SchemaClient Client()
        {
            var plugin = SchemaPlugIn.Instance;
            if (!plugin.Connected) throw new SchemaException("Rhino isn't connected to Schema yet. Run SchemaConnect first.", 401);
            return new SchemaClient(plugin.Server, plugin.Token);
        }

        /// <summary>
        /// Runs work that talks to Schema and waits for it while Rhino keeps drawing and answering. Esc cancels it
        /// (OperationCanceledException). Only one thing runs at a time.
        /// </summary>
        public static T Run<T>(string status, Func<CancellationToken, Task<T>> work)
        {
            if (busy) throw new SchemaException("Schema is still busy with the last thing you asked. Press Esc to cancel it.", 0);
            busy = true;
            var cancel = new CancellationTokenSource();
            EventHandler onEscape = (s, e) => cancel.Cancel();
            RhinoApp.EscapeKeyPressed += onEscape;
            RhinoApp.SetCommandPrompt(status + " (Esc to cancel)");
            try
            {
                var task = Task.Run(() => work(cancel.Token), cancel.Token);
                while (!task.IsCompleted)
                {
                    RhinoApp.Wait();
                    Thread.Sleep(25);
                }
                if (task.IsCanceled) throw new OperationCanceledException();
                if (task.IsFaulted)
                {
                    var e = task.Exception.GetBaseException();
                    if (e is OperationCanceledException) throw new OperationCanceledException();
                    if (e is SchemaException s)
                    {
                        if (s.SignedOut) Forget();
                        throw new SchemaException(s.Message, s.Status);
                    }
                    throw new SchemaException("Something went wrong talking to Schema: " + e.Message, 0);
                }
                return task.Result;
            }
            finally
            {
                RhinoApp.EscapeKeyPressed -= onEscape;
                cancel.Dispose();
                busy = false;
                RhinoApp.SetCommandPrompt("Command");
            }
        }

        /// <summary>Forgets the connected account on this computer (the token stays valid until it is disconnected on the profile page).</summary>
        public static void Forget()
        {
            var plugin = SchemaPlugIn.Instance;
            plugin.Token = "";
            plugin.AccountName = "";
            plugin.Save();
            plugin.RaiseChanged();
        }

        /// <summary>
        /// Runs something a command or a panel button asked for and says how it went on the command line. True when it worked.
        /// </summary>
        public static bool Try(Action action)
        {
            try
            {
                action();
                return true;
            }
            catch (OperationCanceledException)
            {
                RhinoApp.WriteLine("Schema: cancelled.");
            }
            catch (SchemaException e)
            {
                RhinoApp.WriteLine("Schema: " + e.Message);
            }
            catch (Exception e)
            {
                RhinoApp.WriteLine("Schema: that didn't work (" + e.Message + ").");
            }
            return false;
        }
    }
}
