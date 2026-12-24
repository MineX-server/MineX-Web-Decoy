package com.minex.breach;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.google.inject.Inject;
import com.velocitypowered.api.command.SimpleCommand;
import com.velocitypowered.api.event.Subscribe;
import com.velocitypowered.api.event.command.CommandExecuteEvent;
import com.velocitypowered.api.event.connection.PreLoginEvent;
import com.velocitypowered.api.event.player.KickedFromServerEvent;
import com.velocitypowered.api.event.player.PlayerChooseInitialServerEvent;
import com.velocitypowered.api.event.proxy.ProxyInitializeEvent;
import com.velocitypowered.api.event.proxy.ProxyPingEvent;
import com.velocitypowered.api.plugin.Plugin;
import com.velocitypowered.api.proxy.Player;
import com.velocitypowered.api.proxy.ProxyServer;
import com.velocitypowered.api.proxy.server.RegisteredServer;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.regex.Pattern;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.TextComponent;
import net.kyori.adventure.text.event.ClickEvent;
import net.kyori.adventure.text.format.NamedTextColor;
import org.slf4j.Logger;

/** Sends people straight into a match and lets them pick an arena. The director decides who sits where. */
@Plugin(id = "breach", name = "Breach", version = "1.0.0")
public final class Lobby {
  private static final Pattern OURS = Pattern.compile("(?i)mx(blue|red)[1-4]");
  private final ProxyServer proxy;
  private final Logger log;
  private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
  private final String director = "http://127.0.0.1:" + Optional.ofNullable(System.getenv("BREACH_ADMIN_PORT")).orElse("26091");
  private final String privacy = Optional.ofNullable(System.getenv("BREACH_PRIVACY_URL")).orElse("");
  private volatile JsonArray arenas = new JsonArray();
  private final Set<Integer> hunted = new HashSet<>();

  @Inject
  public Lobby(ProxyServer proxy, Logger log) {
    this.proxy = proxy;
    this.log = log;
  }

  private CompletableFuture<JsonElement> ask(String path) {
    var request = HttpRequest.newBuilder(URI.create(director + path)).timeout(Duration.ofSeconds(4)).build();
    return http.sendAsync(request, HttpResponse.BodyHandlers.ofString()).thenApply(r -> JsonParser.parseString(r.body()));
  }

  private Optional<RegisteredServer> route() {
    try {
      int n = ask("/route").join().getAsJsonObject().get("arena").getAsInt();
      return proxy.getServer("a" + n);
    } catch (RuntimeException e) {
      log.warn("The director did not answer: {}", e.toString());
      return Optional.empty();
    }
  }

  private void command(String name, SimpleCommand command) {
    proxy.getCommandManager().register(proxy.getCommandManager().metaBuilder(name).plugin(this).build(), command);
  }

  @Subscribe
  public void ready(ProxyInitializeEvent e) {
    command("arenas", i -> {
      if (!(i.source() instanceof Player p)) return;
      if (i.arguments().length == 1 && i.arguments()[0].matches("[1-9]")) {
        go(p, Integer.parseInt(i.arguments()[0]));
        return;
      }
      list(p);
    });
    for (String verb : List.of("play", "watch"))
      command(verb, i -> {
        if (i.source() instanceof Player p)
          p.getCurrentServer().ifPresent(s -> ask("/" + verb + "?name=" + p.getUsername() + "&arena=" + s.getServerInfo().getName().substring(1)));
      });
    command("privacy", i -> {
      if (i.source() instanceof Player p) notice(p);
    });
    proxy.getScheduler().buildTask(this, this::refresh).repeat(Duration.ofSeconds(2)).schedule();
  }

  private void go(Player p, int n) {
    proxy.getServer("a" + n).filter(s -> open(n)).ifPresentOrElse(
        s -> p.createConnectionRequest(s).fireAndForget(),
        () -> p.sendMessage(Component.text("That arena is asleep. Pick another one.", NamedTextColor.YELLOW)));
  }

  private boolean open(int n) {
    for (JsonElement a : arenas) if (a.getAsJsonObject().get("arena").getAsInt() == n) return true;
    return false;
  }

  private static String text(JsonObject o, String key) {
    return o.has(key) && !o.get(key).isJsonNull() ? o.get(key).getAsString() : null;
  }

  private void list(Player p) {
    p.sendMessage(Component.text("ARENAS", NamedTextColor.GOLD));
    for (JsonElement e : arenas) {
      JsonObject a = e.getAsJsonObject();
      int n = a.get("arena").getAsInt();
      String attacker = text(a, "attacker"), family = text(a, "family"), person = text(a, "person");
      JsonArray score = a.getAsJsonArray("score");
      TextComponent.Builder line = Component.text().append(Component.text(" " + n + "  ", NamedTextColor.WHITE));
      if (attacker == null) line.append(Component.text(person == null ? "Empty. Play our own AI" : person + " against our own AI", NamedTextColor.GRAY));
      else {
        line.append(Component.text(attacker + ("unknown".equals(family) ? "" : " (" + family + ")"), NamedTextColor.RED));
        line.append(Component.text(" against " + (person == null ? "our own AI" : person) + "  " + score.get(0) + " : " + score.get(1), NamedTextColor.GRAY));
      }
      line.append(Component.text(person == null ? "  [ Play ]" : "  [ Watch ]", person == null ? NamedTextColor.GREEN : NamedTextColor.AQUA).clickEvent(ClickEvent.runCommand("/arenas " + n)));
      p.sendMessage(line.build());
    }
  }

  private void notice(Player p) {
    p.sendMessage(Component.text("We record matches to study how AIs play. Your name and address are not in that record. ", NamedTextColor.GRAY)
        .append(privacy.isEmpty() ? Component.empty() : Component.text("[ Details ]", NamedTextColor.AQUA).clickEvent(ClickEvent.openUrl(privacy))));
  }

  /** Keep the list of arenas, and tell people when an AI hacker has nobody to play. */
  private void refresh() {
    ask("/lobbies").thenAccept(v -> {
      arenas = v.getAsJsonArray();
      Set<Integer> now = new HashSet<>();
      for (JsonElement e : arenas) {
        JsonObject a = e.getAsJsonObject();
        int n = a.get("arena").getAsInt();
        if (text(a, "attacker") == null) continue;
        now.add(n);
        if (text(a, "person") != null || !hunted.add(n)) continue;
        Component call = Component.text("◆ " + (text(a, "attacker").startsWith("AI") ? "An AI hacker" : "An invited AI") + " is in arena " + n + ". ", NamedTextColor.RED)
            .append(Component.text("[ Play it ]", NamedTextColor.GREEN).clickEvent(ClickEvent.runCommand("/arenas " + n)));
        for (Player p : proxy.getAllPlayers())
          if (p.getCurrentServer().map(s -> !s.getServerInfo().getName().equals("a" + n)).orElse(false)) p.sendMessage(call);
      }
      hunted.retainAll(now);
    }).exceptionally(x -> null);
  }

  @Subscribe
  public void name(PreLoginEvent e) {
    if (OURS.matcher(e.getUsername()).matches())
      e.setResult(PreLoginEvent.PreLoginComponentResult.denied(Component.text("This name belongs to one of our AIs.")));
  }

  @Subscribe
  public void first(PlayerChooseInitialServerEvent e) {
    route().ifPresentOrElse(e::setInitialServer,
        () -> e.getPlayer().disconnect(Component.text("The arenas are starting. Try again in half a minute.", NamedTextColor.YELLOW)));
    proxy.getScheduler().buildTask(this, () -> notice(e.getPlayer())).delay(Duration.ofSeconds(4)).schedule();
  }

  @Subscribe
  public void lost(KickedFromServerEvent e) {
    Optional<RegisteredServer> other = e.kickedDuringServerConnect() ? Optional.empty() : route().filter(s -> !s.equals(e.getServer()));
    e.setResult(other.<KickedFromServerEvent.ServerKickResult>map(KickedFromServerEvent.RedirectPlayer::create)
        .orElseGet(() -> KickedFromServerEvent.DisconnectPlayer.create(Component.text("This arena closed. Join again to play on.", NamedTextColor.YELLOW))));
  }

  /** The arenas need one command from people. Nothing else reaches them. */
  @Subscribe
  public void command(CommandExecuteEvent e) {
    if (!(e.getCommandSource() instanceof Player)) return;
    String verb = e.getCommand().split(" ", 2)[0].toLowerCase();
    if (Set.of("arenas", "play", "watch", "privacy").contains(verb)) return;
    if (!verb.equals("trigger")) e.setResult(CommandExecuteEvent.CommandResult.denied());
  }

  @Subscribe
  public void ping(ProxyPingEvent e) {
    int hackers = 0;
    for (JsonElement a : arenas) if (text(a.getAsJsonObject(), "attacker") != null) hackers++;
    e.setPing(e.getPing().asBuilder().description(Component.text("The Breach", NamedTextColor.GOLD)
        .append(Component.text(hackers == 0 ? "\nPlay an AI on a one-block bridge" : "\n" + hackers + (hackers == 1 ? " AI hacker is" : " AI hackers are") + " playing now", NamedTextColor.GRAY))).build());
  }
}
