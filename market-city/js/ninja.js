/* The NinjaTrader 8 add-on, handed out by the Strategies panel with the owner's link filled in. */
const ninjaAddOn = link => String.raw`#region Using declarations
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Globalization;
using System.Net;
using System.Reflection;
using System.Text;
using System.Threading;
using NinjaTrader.Cbi;
using NinjaTrader.NinjaScript;
#endregion

// Market City reporter for NinjaTrader 8.
// Watches the fills of every running strategy and sends them to your city inbox.
// It only reads fills. It never places, changes or cancels an order.
namespace NinjaTrader.NinjaScript.AddOns
{
    public class MarketCityReporter : AddOnBase
    {
        // Your private link. Keep it to yourself.
        private const string Link = "__LINK__";

        private readonly ConcurrentQueue<string> waiting = new ConcurrentQueue<string>();
        private readonly HashSet<string> seen = new HashSet<string>();
        private readonly List<Account> watched = new List<Account>();
        private readonly object gate = new object();
        private Timer timer;
        private int sending;
        private int failures;
        private bool running;
        private DateTime startedAt;

        protected override void OnStateChange()
        {
            if (State == State.SetDefaults)
            {
                Name = "MarketCityReporter";
                Description = "Sends strategy fills to Market City.";
            }
            else if (State == State.Configure || State == State.Active)
                Start();
            else if (State == State.Terminated)
                Stop();
        }

        private void Start()
        {
            lock (gate)
            {
                if (running) return;
                running = true;
            }
            startedAt = NinjaTrader.Core.Globals.Now;
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            Account.AccountStatusUpdate += OnAccountStatus;
            lock (Account.All)
                foreach (Account account in Account.All)
                    Watch(account);
            timer = new Timer(Send, null, 1000, 1000);
            Say("watching strategy fills.");
        }

        private void Stop()
        {
            lock (gate)
            {
                if (!running) return;
                running = false;
            }
            Account.AccountStatusUpdate -= OnAccountStatus;
            lock (watched)
            {
                foreach (Account account in watched)
                    account.ExecutionUpdate -= OnExecution;
                watched.Clear();
            }
            if (timer != null) timer.Dispose();
        }

        private void OnAccountStatus(object sender, AccountStatusEventArgs e)
        {
            Watch(e.Account);
        }

        private void Watch(Account account)
        {
            if (account == null) return;
            lock (watched)
            {
                if (watched.Contains(account)) return;
                watched.Add(account);
                account.ExecutionUpdate += OnExecution;
            }
        }

        // Runs on NinjaTrader's own thread, so it only notes the fill and returns.
        private void OnExecution(object sender, ExecutionEventArgs e)
        {
            try
            {
                Execution fill = e.Execution;
                if (fill == null || fill.Order == null || fill.Instrument == null) return;
                if (fill.Time < startedAt.AddSeconds(-5)) return; // old fills replayed on connecting
                lock (seen)
                    if (!seen.Add(fill.ExecutionId)) return;

                string action;
                switch (fill.Order.OrderAction)
                {
                    case OrderAction.Buy:
                    case OrderAction.BuyToCover: action = "buy"; break;
                    default: action = "sell"; break;
                }

                Account account = sender as Account;
                StringBuilder json = new StringBuilder("{");
                Add(json, "strategy", Owner(fill.Order));
                Add(json, "account", Label(account));
                Add(json, "ticker", fill.Instrument.MasterInstrument.Name);
                Add(json, "action", action);
                Add(json, "qty", fill.Quantity.ToString(CultureInfo.InvariantCulture));
                Add(json, "price", fill.Price.ToString("R", CultureInfo.InvariantCulture));
                Add(json, "commission", fill.Commission.ToString("R", CultureInfo.InvariantCulture));
                Add(json, "point_value", fill.Instrument.MasterInstrument.PointValue.ToString("R", CultureInfo.InvariantCulture));
                Add(json, "id", fill.ExecutionId);
                json.Length--; // the last comma
                json.Append("}");
                waiting.Enqueue(json.ToString());
            }
            catch (Exception error)
            {
                Say("could not read a fill: " + error.Message);
            }
        }

        // NinjaTrader has no documented way to ask an order for its strategy, so this looks the method up by name.
        // Orders without one (manual trades) are grouped under one house per market and account.
        private static string Owner(Order order)
        {
            try
            {
                MethodInfo ask = typeof(Order).GetMethod("GetOwnerStrategy", BindingFlags.Instance | BindingFlags.Public, null, Type.EmptyTypes, null);
                object owner = ask == null ? null : ask.Invoke(order, null);
                if (owner != null)
                {
                    NinjaTrader.NinjaScript.NinjaScript script = owner as NinjaTrader.NinjaScript.NinjaScript;
                    return script != null && !string.IsNullOrEmpty(script.Name) ? script.Name : owner.GetType().Name;
                }
            }
            catch (Exception) { }
            return "Manual or unnamed";
        }

        // Simulation accounts keep their name. Real accounts show only their last four characters.
        private static string Label(Account account)
        {
            string name = account == null ? "" : account.Name;
            if (name.StartsWith("Sim", StringComparison.OrdinalIgnoreCase) || name.StartsWith("Playback", StringComparison.OrdinalIgnoreCase)) return name;
            return name.Length > 4 ? "Account " + name.Substring(name.Length - 4) : name;
        }

        private static void Add(StringBuilder json, string key, string value)
        {
            json.Append('"').Append(key).Append("\":\"");
            foreach (char c in value ?? "")
            {
                if (c == '"' || c == '\\') json.Append('\\').Append(c);
                else if (c < ' ') json.Append(' ');
                else json.Append(c);
            }
            json.Append("\",");
        }

        // Sends in order on a background thread. A fill that fails stays first in line and is tried again.
        private void Send(object state)
        {
            if (Interlocked.Exchange(ref sending, 1) == 1) return;
            try
            {
                string body;
                while (running && waiting.TryPeek(out body))
                {
                    Post(body);
                    waiting.TryDequeue(out body);
                    if (failures > 0) Say("connected again.");
                    failures = 0;
                }
            }
            catch (Exception error)
            {
                failures++;
                if (failures == 1 || failures % 60 == 0) Say(waiting.Count + " fills waiting to send: " + error.Message);
                Thread.Sleep(Math.Min(30, failures * 2) * 1000);
            }
            finally
            {
                Interlocked.Exchange(ref sending, 0);
            }
        }

        private static void Post(string body)
        {
            byte[] data = Encoding.UTF8.GetBytes(body);
            HttpWebRequest request = (HttpWebRequest)WebRequest.Create(Link);
            request.Method = "POST";
            request.ContentType = "application/json";
            request.Timeout = 10000;
            request.ContentLength = data.Length;
            using (System.IO.Stream stream = request.GetRequestStream())
                stream.Write(data, 0, data.Length);
            using (request.GetResponse()) { }
        }

        private static void Say(string message)
        {
            NinjaTrader.Code.Output.Process("Market City: " + message, PrintTo.OutputTab1);
        }
    }
}
`.replace('__LINK__', link);
