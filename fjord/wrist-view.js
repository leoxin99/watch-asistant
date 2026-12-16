// Runs only in the optional combined HTML. The frame is a trusted static
// template. No profile, filename or JSON from the user is put in the markup.
function launchWrist(archive, selectedDay, demoMode) {
  const selected = {
    as_of: archive.latest, provider: "local", sleep: [], daily: [], activities: [],
    coverage: {activities: []}
  };
  for (const [date, r] of archive.map) {
    const {startAt, endAt, total_min, deep_min, light_min, rem_min, awake_min, score,
      resting_hr, min_hr, max_hr, steps, stress_avg} = r;
    if ([total_min, deep_min, light_min, rem_min, awake_min, score].some(actual)) {
      selected.sleep.push({date, start: startAt, end: endAt, total_min, deep_min, light_min, rem_min, awake_min, score});
    }
    if ([resting_hr, min_hr, max_hr, steps, stress_avg].some(actual)) {
      selected.daily.push({date, resting_hr, min_hr, max_hr, steps, stress_avg});
    }
    if (r.complete) selected.coverage.activities.push(date);
    for (const a of r.activities) {
      const item = {type: a.type, start_local: a.time ? date + " " + a.time : date,
        duration_sec: a.raw, distance_m: a.meters, avg_hr: a.avg, max_hr: a.max};
      if (a.manual) item.manual_activity = {duration_sec:a.secs, distance_m:a.meters};
      else if (a.corrected) item.correction = {duration_sec:a.secs};
      selected.activities.push(item);
    }
  }
  const box = node("dialog"), bar = node("div","viewHeader"), frame = node("iframe");
  const status = node("span","",demoMode ? "小屋示例" : "所选角色 · 本机摘要");
  const back = btn("返回小屋", close, "prev");
  box.id = "dashboard";
  box.setAttribute("aria-label","腕记");
  bar.append(back,status);
  box.append(bar,frame);
  let changed = () => false;
  function close() {
    if (!changed() || confirm("返回后会清除腕记中的临时修改。继续返回小屋？")) box.close();
  }
  box.oncancel = event => {event.preventDefault();close()};
  box.onclose = () => {
    panel.freezeScene = false;
    frame.remove();
    box.remove();
  };
  frame.title = "腕记 · 手表分析";
  frame.referrerPolicy = "no-referrer";
  frame.hidden = true;
  frame.onload = () => {
    frame.onload = null;
    try {
      if (frame.contentDocument?.URL !== "about:srcdoc") throw Error();
      changed = frame.contentWindow.useWatchSummary(selected,selectedDay,demoMode,close,
        message => {status.textContent = message});
      frame.hidden = false;
    } catch {
      status.textContent = "无法打开腕记，请返回投影";
    }
  };
  frame.srcdoc = JSON.parse($("wristSource").textContent);
  document.body.append(box);
  panel.freezeScene = true;
  box.showModal();
  back.focus();
}
