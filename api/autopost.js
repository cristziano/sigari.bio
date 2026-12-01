const { limited } = require("./_limit");
// GET /api/autopost: posts 4 random Pinterest pictures in the 18k pfps channel,
// once a day. A scheduler (GitHub Actions, every hour) just opens this address:
// the function itself decides if it is time, so opening it more often cannot spam.
// Every post: 4 pictures of one topic, only pictures. The next post uses another topic.
// State lives in the channel itself (the invisible link of the bot's pictures).
//   ?dry=1  -> only shows what it would post (nothing is sent)
//   ?test=1 -> posts now, without waiting a day (never twice within an hour); &topic=xyz chooses one of TOPICS
const { discord } = require("./_discord");
const { pinterest, shuffle, isMatching } = require("./_pinterest");

const CHANNEL = "1441581025133199440"; // pfps (also feeds the Foto library of the site); empty = a channel with "pinterest" or "auto" in its name
const SETS = "1531029648593518866"; // any channel of the 18k server, to find the server
async function findChannel() {
  if (CHANNEL) return CHANNEL;
  const ch = await discord(`/channels/${SETS}`);
  const all = await discord(`/guilds/${ch.guild_id}/channels`);
  const c = all.find(x => x.type === 0 && /pinterest/i.test(x.name)) || all.find(x => x.type === 0 && /auto/i.test(x.name));
  return c ? c.id : "";
}
const EVERY = 23.5 * 3600e3; // the hourly scheduler + this gap = one picture a day

// Real artists of the 18k vibe and live photos: vague "aesthetic" searches bring memes and text, so none here
const TOPICS = [
  "nettspend", "osamason", "underground artist",
  "ken carson", "destroy lonely", "yeat", "2hollis", "lucki rapper", "che rapper", "xaviersobased", "fakemink",
  "jaydes rapper", "prettifun", "slayr rapper", "lazer dim 700", "1oneam", "summrs", "autumn! rapper", "bladee",
  "ecco2k", "yung lean", "surf gang", "bnyx", "rich amiri", "homixide gang", "nettspend live", "osamason live",
  "ken carson live", "destroy lonely live", "rage concert", "underground rap concert", "opium concert"
];


// PAUSED: true stops the bot. (2026-11-15 paused: too many pictures; 2026-12-01 back on, one picture a day.)
const PAUSED = false;

module.exports = async (req, res) => {
  if (PAUSED) { res.setHeader("Content-Type", "application/json; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); return res.end(JSON.stringify({ paused: true })); }
  if (limited(req, res, "autopost", 10)) return; // traffic guard (see _limit.js)
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  const dry = /[?&]dry=1/.test(req.url || ""), test = /[?&]test=1/.test(req.url || "");
  try {
    const CH = await findChannel();
    if (!CH && !dry) { res.statusCode = 503; return res.end(JSON.stringify({ error: "Non trovo il canale: crea un canale con \"pinterest\" o \"auto\" nel nome, o mandami il suo ID." })); }
    // Posts are only pictures. The topic is kept in the (invisible) link of the pictures,
    // so the bot knows what it already used without writing anything in the channel.
    const SEARCH = "https://www.pinterest.com/search/pins/?q=";
    const topicOf = m => { const e = (m.embeds || []).find(x => x.url && x.url.startsWith(SEARCH)); return e ? decodeURIComponent(e.url.slice(SEARCH.length)) : ""; };
    let last = 0;
    const seen = new Set(), recentTopics = [];
    if (CH) {
      const me = await discord("/users/@me");
      // People post here too: go back up to 500 messages to find the bot's last post
      let msgs = [], before = "";
      for (let page = 0; page < 5; page++) {
        const batch = await discord(`/channels/${CH}/messages?limit=100${before ? "&before=" + before : ""}`);
        msgs = msgs.concat(batch);
        if (batch.length < 100 || batch.some(m => m.author && m.author.id === me.id && topicOf(m))) break;
        before = batch[batch.length - 1].id;
      }
      const mine = msgs.filter(m => m.author && m.author.id === me.id && topicOf(m));
      // The first test had a title and a "topic 1/3" footer: remove posts in that old style
      if (!dry) for (const m of mine.filter(m => m.embeds.some(e => e.title || e.footer))) await discord(`/channels/${CH}/messages/${m.id}`, { method: "DELETE" }).catch(() => {});
      const kept = mine.filter(m => !m.embeds.some(e => e.title || e.footer));
      mine.forEach(m => m.embeds.forEach(e => e.image && e.image.url && seen.add(e.image.url.split("?")[0])));
      kept.forEach(m => { const tp = topicOf(m); if (!recentTopics.includes(tp)) recentTopics.push(tp); });
      if (kept[0]) last = Date.parse(kept[0].timestamp);
    }
    // A new topic every post, never one of the last 10
    const fresh = TOPICS.filter(x => !recentTopics.slice(0, 10).includes(x));
    // ?test=1&topic=xyz picks the topic of a test post by hand
    // SAFETY: anyone can open this link, so a hand-picked topic must be one of the list above
    // (otherwise a stranger could make the bot post the pictures of any search in the channel)
    const forcedM = (test || dry) && /[?&]topic=([^&]+)/.exec(req.url || "");
    const forced = forcedM && TOPICS.find(x => x === decodeURIComponent(forcedM[1].replace(/\+/g, " ")).trim().toLowerCase());
    const topic = forced ? forced
      : recentTopics.length ? shuffle(fresh.length ? fresh : TOPICS.slice())[0] : TOPICS[0];
    if (test && last && Date.now() - last < 60 * 60e3) return res.end(JSON.stringify({ skipped: true, reason: "ultimo invio meno di un'ora fa" }));
    if (!dry && !test && last && Date.now() - last < EVERY) return res.end(JSON.stringify({ skipped: true, next_in_min: Math.round((EVERY - (Date.now() - last)) / 60000) }));

    const res0 = await pinterest(topic);
    const fresh0 = u => !seen.has(u.split("?")[0]);
    const found = res0.filter(fresh0);
    // Matching topics: 2 real pairs (A, B, A, B) from carousel pins; otherwise 4 single pictures
    const pairs = shuffle(res0.pairs.filter(p => p.every(fresh0)));
    const pick = isMatching(topic) && pairs.length ? pairs.slice(0, 2).flat().concat(shuffle(found).slice(0, Math.max(0, 4 - pairs.slice(0, 2).length * 2))).slice(0, 4) : shuffle(found).slice(0, 4);
    if (pick.length < 2) { res.statusCode = 502; return res.end(JSON.stringify({ error: "Pinterest non ha dato abbastanza foto per questo topic.", topic })); }
    // Only pictures: no title, no text. Embeds that share the same url show up as one gallery.
    const link = SEARCH + encodeURIComponent(topic);
    const pairsUsed = isMatching(topic) ? Math.min(2, pairs.length) : 0;
    const embeds = pick.map(u => ({ url: link, image: { url: u } }));
    if (dry) return res.end(JSON.stringify({ dry: true, channel: CH || null, topic, query: res0.query, found: found.length, pairs: res0.pairs.length, pairs_used: pairsUsed, would_post: pick }));
    await discord(`/channels/${CH}/messages`, { method: "POST", body: JSON.stringify({ embeds, allowed_mentions: { parse: [] } }) });
    res.end(JSON.stringify({ ok: true, topic, query: res0.query, posted: pick.length, pairs_used: pairsUsed }));
  } catch (e) {
    res.statusCode = e.status || 500;
    res.end(JSON.stringify({ error: e.message }));
  }
};
