// pipeline.mjs
function unpack(text, count) {
  if (typeof text !== "string" || !text.trim())
    throw Error("Model returned an empty response");
  const s = text.replace(/\r\n?/g, `
`).trim().replace(/^<think>[\s\S]*?<\/think>/i, "").trim().replace(/^```(?:json|text|plaintext)?\s*\n?([\s\S]*?)\n?```$/i, "$1").trim();
  if (!s || /^<think>|^```/i.test(s))
    throw Error("Response empty or incomplete");
  if (/^(?:\[\s*["{\]]|\{\s*"|"[\s\S]*"$)/.test(s)) {
    let value;
    try {
      value = JSON.parse(s);
    } catch {
      throw Error("Response: invalid JSON. Edit the text manually.");
    }
    const list = value?.prompts ?? value?.frames ?? value;
    return (Array.isArray(list) ? list : [list]).map((v) => v?.prompt ?? v);
  }
  const blocks = s.split(/^[ \t]*(?:<<<FRAME>>>|---+)[ \t]*$/im);
  const label = /^[ \t]*(?:#{1,4}\s*)?(?:\*\*)?(?:(?:prompt|frame|scene|\u043f\u0440\u043e\u043c\u043f\u0442|\u0441\u0446\u0435\u043d\u0430|\u043a\u0430\u0434\u0440)\s*#?\d*|\d+)[.):：-](?:\*\*)?(?:[ \t]+|\n|$)/gim;
  if (blocks.length > 1)
    return blocks.map((x) => x.trim().replace(label, ""));
  const matches = [...s.matchAll(label)];
  if (matches.length && matches[0].index === 0)
    return matches.map((m, i) => s.slice(m.index + m[0].length, matches[i + 1]?.index));
  const paragraphs = s.split(/\n[ \t]*\n+/);
  if (count > 1 && paragraphs.length === 1)
    return s.split(`
`);
  return paragraphs;
}
function parseFrames(text, count) {
  const prompts = unpack(text, count).map((x) => typeof x === "string" ? x.trim() : "");
  if (prompts.length !== count)
    throw Error(`Response: frames found ${prompts.length}, expected ${count}. Separate frames with a line containing <<<FRAME>>>`);
  const seen = new Set;
  for (const [i, p] of prompts.entries()) {
    if (!p || p.length > 1e4)
      throw Error(`Frame ${i + 1}: empty or longer than 10,000 characters`);
    if (/^(?:i (?:can[’']t|cannot|am unable|apologize)|i[’']m sorry|sorry[,!]|\u044f \u043d\u0435 \u043c\u043e\u0433\u0443|\u0438\u0437\u0432\u0438\u043d\u0438\u0442\u0435[,!]|error:)/i.test(p))
      throw Error("Model returned a refusal or error");
    const key = p.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(key))
      throw Error(`Model repeated a prompt at frame ${i + 1}`);
    seen.add(key);
  }
  return prompts;
}
async function illustrate(api, count, active) {
  if (!Number.isInteger(count) || count < 1 || count > 5)
    throw Error("Choose 1–5 frames");
  const text = await api.plan();
  if (!active())
    return;
  const prompts = parseFrames(text, count);
  const attachments = [];
  for (const [i, prompt] of prompts.entries()) {
    if (!active())
      return;
    const { imageId, mime } = await api.draw(prompt, i);
    if (!active())
      return;
    if (!imageId)
      throw Error("Lumiverse did not save the image");
    attachments.push({ type: "image", image_id: imageId, mime_type: mime, original_filename: `scene-${i + 1}.${mime.split("/")[1]}` });
  }
  if (active())
    await api.post({ name: "Scene Frames", is_user: false, content: "", extra: { hidden: true, scene_frames: true, attachments } });
}

// frontend.js
function setup(ctx) {
  const pending = new Map;
  let seq = 0, dead = false, epoch = 0, busy = false, key, c, action;
  const session = Date.now() + "-" + Math.random();
  const off = ctx.onBackendMessage((p) => pending.get(p?.id)?.(p));
  function call(op, fields2 = {}) {
    return new Promise((resolve, reject) => {
      const id = session + "-" + ++seq;
      const timer = setTimeout(() => done({ error: "Timeout: " + op }), op === "init" ? 20000 : 240000);
      function done({ data, error }) {
        clearTimeout(timer);
        pending.delete(id);
        error ? reject(Error(error)) : resolve(data);
      }
      pending.set(id, done);
      try {
        ctx.sendToBackend({ id, op, ...fields2 });
      } catch (e) {
        done({ error: e.message });
      }
    });
  }
  const icon = (on) => `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9" r="1.3"/><path d="M4 17l5-5 3 3 4-5 5 6"/>${on ? "" : '<path d="M2 2l20 20"/>'}</svg>`;
  const tab = ctx.ui.registerDrawerTab({ id: "frames", title: "Scene Frames", shortName: "Frames", iconSvg: icon(true) });
  const box = document.createElement("div");
  tab.root.append(box);
  box.style.cssText = "display:grid;gap:12px;padding:14px;min-width:0;overflow:auto;max-height:100%;color:inherit";
  function el(tag, text, parent = box) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }
  const status = el("div", "Loading profiles…");
  status.setAttribute("role", "status");
  function note(text) {
    status.textContent = text;
  }
  function flash(text) {
    note(text);
    const toast = el("div", text, document.body);
    toast.style.cssText = "position:fixed;bottom:22%;left:50%;transform:translateX(-50%);background:#20252e;color:white;z-index:2147483646;border-radius:16px;padding:8px 14px;pointer-events:none;font-size:14px;text-align:center;max-width:85vw";
    setTimeout(() => toast.remove(), 2300);
  }
  const fields = {};
  function field(key2, title, tag = "select") {
    const label = el("label", title);
    const elem = el(tag, "", label);
    elem.style.cssText = "display:block;width:100%;box-sizing:border-box;font:inherit;font-size:16px;color:inherit;background:var(--lumiverse-fill,transparent);border:1px solid var(--lumiverse-border,#888);border-radius:10px;padding:9px;margin-top:5px";
    fields[key2] = elem;
    return elem;
  }
  for (const [k, name] of [["text", "Text"], ["image", "Image"]]) {
    field(k, name + " · connection");
    field(k + "Model", name + " · model");
  }
  const count = field("count", "Frames per reply");
  for (let i = 1;i <= 5; i++)
    count.add(new Option(i, i));
  const depth = field("depth", "Recent messages (1–200)", "input");
  depth.type = "number";
  depth.min = 1;
  depth.max = 200;
  const instruction = field("instruction", "Text model instructions", "textarea");
  instruction.rows = 6;
  el("small", "Auto runs after a new reply in the open chat. Each frame uses a separate image request. Hidden messages are excluded.");
  function button(text, fn) {
    const b = el("button", text);
    b.style.cssText = "background:var(--lumiverse-fill,#48505a);color:inherit;padding:12px;border:0;border-radius:10px";
    b.onclick = fn;
    return b;
  }
  function save() {
    if (!c)
      return false;
    const v = Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.value.trim()]));
    if (Object.values(v).some((x) => !x) || !depth.checkValidity()) {
      flash("Complete the Scene Frames settings");
      return false;
    }
    c = { ...v, depth: +v.depth, count: +v.count, on: c.on };
    localStorage.setItem(key, JSON.stringify(c));
    note("Saved");
    return true;
  }
  button("Save", save);
  button("Generate now", () => {
    if (save())
      start();
  });
  button("Refresh profiles", init);
  function register() {
    action?.destroy();
    action = ctx.ui.registerInputBarAction({ id: "toggle_frames", label: "Illustrations: " + (c?.on ? "on" : "off"), iconSvg: icon(c?.on), enabled: true });
    action.onClick(() => {
      if (!c)
        return flash("Open Scene Frames");
      if (!c.on && !save())
        return;
      c.on = !c.on;
      epoch++;
      localStorage.setItem(key, JSON.stringify(c));
      register();
      flash(c.on ? "Illustrations on" : "Illustrations off");
    });
  }
  async function init() {
    try {
      const data = await call("init");
      if (dead)
        return;
      key = "scene_frames.v1." + data.userId;
      c = JSON.parse(localStorage.getItem(key) || "null") || { count: 1, depth: 12, on: false, instruction: "Illustrate the latest scene. Keep appearance, outfits, lighting and location consistent. Write detailed English visual prompts with composition and character actions." };
      for (const k of ["depth", "count", "instruction"])
        fields[k].value = c[k];
      for (const k of ["text", "image"]) {
        const select = fields[k], model = fields[k + "Model"], rows = data[k];
        select.replaceChildren(new Option("Choose a profile", ""));
        for (const row of rows)
          select.add(new Option(row.name + " · " + row.model, row.id));
        select.value = c[k] || "";
        select.onchange = async () => {
          const profile = select.value, row = rows.find((x) => x.id === profile);
          model.replaceChildren();
          if (!row)
            return;
          const add = (id, label) => {
            if (id && ![...model.options].some((o) => o.value === id))
              model.add(new Option(label || id, id));
          };
          add(row.model);
          if (profile === c[k] && c[k + "Model"]) {
            add(c[k + "Model"]);
            model.value = c[k + "Model"];
          }
          try {
            const choices = await call("models", { kind: k, profile });
            if (profile === select.value)
              for (const m of choices)
                add(m.id, m.label);
          } catch {
            note("Model list unavailable. Using the saved or default model.");
          }
        };
        select.onchange();
      }
      if (!fields.image.value || !fields.text.value)
        c.on = false;
      register();
      note(c.on ? "Auto on" : "Auto off");
    } catch (e) {
      note(e.message);
    }
  }
  const repair = el("details", "");
  el("summary", "Review or edit prompts", repair);
  el("p", "Paste the model response. Separate frames with a blank line or a line containing <<<FRAME>>>. Running again incurs charges for the entire image series.", repair);
  const raw = el("textarea", "", repair);
  raw.rows = 6;
  raw.style.cssText = "width:100%;box-sizing:border-box;font-size:16px";
  const info = el("div", "", repair);
  function validate() {
    try {
      const list = parseFrames(raw.value, +count.value);
      info.textContent = `Frames detected: ${list.length}`;
      return true;
    } catch (e) {
      info.textContent = e.message;
      return false;
    }
  }
  repair.append(button("Validate locally", validate), button("Generate without LLM", () => {
    if (validate() && save())
      start(null, raw.value);
  }));
  let last;
  async function start(event, manual) {
    const chatId = ctx.getActiveChat()?.chatId;
    if (!chatId)
      return flash("Open a chat");
    if (busy)
      return;
    const token = epoch, active = () => !dead && token === epoch && chatId === ctx.getActiveChat()?.chatId;
    const args = { chatId, c: { ...c }, messageId: event?.messageId };
    busy = true;
    try {
      note("Preparing prompts…");
      await illustrate({ plan: async () => {
        const text = manual ?? await call("plan", args);
        if (active())
          try {
            parseFrames(text, args.c.count);
          } catch (e) {
            raw.value = typeof text === "string" ? text : "";
            repair.open = true;
            info.textContent = e.message;
            throw e;
          }
        return text;
      }, draw: (prompt, i) => {
        note(`Frame ${i + 1} / ${args.c.count}`);
        return call("draw", { ...args, prompt });
      }, post: async (body) => {
        const response = await fetch("/api/v1/chats/" + encodeURIComponent(chatId) + "/messages", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (!response.ok)
          throw Error("Posting: HTTP " + response.status);
        const msg = await response.json();
        const saved = msg.extra?.attachments, expected = body.extra.attachments;
        if (msg.extra?.hidden !== true || saved?.length !== expected.length || expected.some((item, i) => saved[i]?.image_id !== item.image_id))
          throw Error("Could not confirm all frames were saved in order and excluded from context");
      } }, args.c.count, active);
      if (active())
        note("Done");
    } catch (e) {
      if (active())
        flash(e.message);
    } finally {
      busy = false;
    }
  }
  const unsub = ctx.events.on("GENERATION_ENDED", (e) => {
    if (!c?.on || busy || e.error || !e.messageId || e.chatId !== ctx.getActiveChat()?.chatId || e.generationType && e.generationType !== "normal" || last === (e.generationId || e.messageId))
      return;
    last = e.generationId || e.messageId;
    start(e);
  });
  const switchOff = ctx.events.on("CHAT_SWITCHED", () => {
    epoch++;
    raw.value = "";
    info.textContent = "";
    repair.open = false;
  });
  register();
  init();
  return () => {
    dead = true;
    epoch++;
    unsub();
    switchOff();
    off?.();
    action.destroy();
    tab.destroy();
    for (const done of pending.values())
      done({ error: "Stopped" });
  };
}
export {
  setup
};
