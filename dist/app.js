(() => {
  "use strict";

  const prefix = "jiho-growth.record.v1.";
  const $ = selector => document.querySelector(selector);
  const units = { height: "cm", weight: "kg" };
  const metricNames = { height: "키", weight: "몸무게" };
  const icons = {
    measure: '<path d="m4 16 12-12 4 4L8 20zM11 9l2 2m1-5 2 2M8 12l2 2"/>',
    diary: '<path d="M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zm0 13a2 2 0 0 1 2-2h12M9 8h6"/>',
    edit: '<path d="m14 5 5 5M4 20l5-1L20 8a2.1 2.1 0 0 0-4-4L5 15z"/>',
    remove: '<path d="M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13M10 11v5m4-5v5"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    leaf: '<path d="M12 21V11M12 15C5 16 3 11 3 7c5 0 9 2 9 8Zm0-3c0-6 3-9 9-9 0 6-3 9-9 9Z"/>'
  };

  let entries = [];
  let tab = "all";
  let metric = "height";
  let toastTimer;

  const dialog = document.createElement("dialog");
  dialog.className = "record-dialog";
  dialog.setAttribute("aria-labelledby", "record-dialog-title");
  const toast = document.createElement("div");
  toast.className = "app-toast";
  toast.setAttribute("role", "status");
  toast.hidden = true;
  const importFile = document.createElement("input");
  importFile.type = "file";
  importFile.accept = ".json,application/json";
  importFile.hidden = true;
  importFile.addEventListener("change", () => {
    const file = importFile.files[0];
    if (file) restore(file);
    importFile.value = "";
  });
  document.body.append(dialog, toast, importFile);

  function icon(name) {
    return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
  }

  function notify(message) {
    clearTimeout(toastTimer);
    toast.textContent = message;
    toast.hidden = false;
    toastTimer = setTimeout(() => { toast.hidden = true; }, 3500);
  }

  function localDate(date = new Date()) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  }

  function formatDate(date) {
    const [year, month, day] = date.split("-");
    return year + "년 " + Number(month) + "월 " + Number(day) + "일";
  }

  function formatNumber(number) {
    return number.toLocaleString("ko-KR", { maximumFractionDigits: 1 });
  }

  function sorted(records) {
    return records.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  }

  function hasMeasure(number) {
    return Number.isFinite(number) && number > 0;
  }

  function validRecord(record, id) {
    if (!record || typeof id !== "string" || !/^[a-zA-Z0-9-]{1,100}$/.test(id) || record.id !== id) return false;
    if (typeof record.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(record.date)) return false;
    const date = new Date(record.date);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== record.date) return false;
    if (typeof record.createdAt !== "string" || !Number.isFinite(Date.parse(record.createdAt))) return false;
    if (new Date(record.createdAt).toISOString() !== record.createdAt) return false;
    if (typeof record.note !== "string" || record.note.length > 10000) return false;
    if (record.type === "diary") return typeof record.title === "string" && record.title.trim() !== "" && record.title.length <= 120;
    if (record.type !== "measure" || (!hasMeasure(record.height) && !hasMeasure(record.weight))) return false;
    const validValue = (value, max) => value === null || (hasMeasure(value) && value >= 0.1 && value <= max && Math.abs(value * 10 - Math.round(value * 10)) < 1e-8);
    return validValue(record.height, 300) && validValue(record.weight, 500);
  }

  function readRecords() {
    const records = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith(prefix)) continue;
        try {
          const record = JSON.parse(localStorage.getItem(key));
          if (validRecord(record, key.slice(prefix.length))) records.push(record);
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
        }
      }
      entries = sorted(records);
    } catch {
      notify("브라우저 저장 공간에 접근할 수 없어요.");
    }
  }

  function renderStats() {
    for (const key of Object.keys(units)) {
      const latest = entries.find(entry => entry.type === "measure" && hasMeasure(entry[key]));
      $("#" + key + "Value").textContent = latest ? formatNumber(latest[key]) : "—";
      const meta = $("#" + key + "Meta");
      if (meta) meta.textContent = latest ? formatDate(latest.date) : "아직 측정 전이에요";
    }
    $("#recordCount").textContent = entries.length.toLocaleString("ko-KR");
  }

  function renderChart() {
    const frame = $("#chart");
    const points = entries.filter(entry => entry.type === "measure" && hasMeasure(entry[metric])).reverse();
    const left = 46, right = 578, top = 18, bottom = 122;
    const unit = units[metric];
    let grid = "";
    for (let i = 0; i < 4; i++) {
      const y = top + i * (bottom - top) / 3;
      grid += '<line x1="' + left + '" x2="' + right + '" y1="' + y + '" y2="' + y + '" stroke="#dbdfd8" stroke-dasharray="4 5"/>';
    }
    const range = $("#chartRange");
    if (range) range.textContent = points.length ? formatDate(points[0].date) + " ~ " + formatDate(points.at(-1).date) : "";
    const svgTag = '<svg class="trend-plot" width="600" height="160" viewBox="0 0 600 160" ';
    if (!points.length) {
      frame.innerHTML = svgTag + 'aria-hidden="true">' + grid + '</svg><div class="chart-empty"><strong>첫 ' + metricNames[metric] + ' 기록을 기다리고 있어요</strong><span>측정값을 남기면 성장 그래프가 그려져요.</span></div>';
      return;
    }

    let min = Infinity, max = -Infinity;
    for (const point of points) {
      min = Math.min(min, point[metric]);
      max = Math.max(max, point[metric]);
    }
    const margin = Math.max((max - min) * 0.15, metric === "height" ? 1 : 0.3);
    min = Math.max(0, min - margin);
    max += margin;
    const start = Date.parse(points[0].date);
    const end = Date.parse(points.at(-1).date);
    const coords = points.map(point => ({
      x: start === end ? (left + right) / 2 : left + (Date.parse(point.date) - start) / (end - start) * (right - left),
      y: bottom - (point[metric] - min) / (max - min) * (bottom - top),
      point
    }));
    let labels = "";
    for (let i = 0; i < 4; i++) {
      const y = top + i * (bottom - top) / 3;
      labels += '<text x="' + (left - 9) + '" y="' + (y + 4) + '" text-anchor="end">' + formatNumber(max - i * (max - min) / 3) + '</text>';
    }
    const axis = start === end ? [coords[0]] : [coords[0], coords.at(-1)];
    axis.forEach(({ x, point }, index) => {
      const anchor = axis.length === 1 ? "middle" : index === 0 ? "start" : "end";
      labels += '<text x="' + x + '" y="148" text-anchor="' + anchor + '">' + point.date.replaceAll("-", ".") + '</text>';
    });

    const color = metric === "height" ? "#795c90" : "#a76446";
    const path = coords.map(({ x, y }) => x + "," + y).join(" ");
    const circles = coords.map(({ x, y, point }) => '<circle cx="' + x + '" cy="' + y + '" r="4" fill="white" stroke="' + color + '" stroke-width="2.5"><title>' + formatDate(point.date) + ' · ' + formatNumber(point[metric]) + ' ' + unit + '</title></circle>').join("");
    frame.innerHTML = svgTag + 'role="img" aria-label="' + metricNames[metric] + ' 변화, ' + points.length + '개 측정값. 최근 ' + formatNumber(points.at(-1)[metric]) + ' ' + unit + '">' + grid + '<g fill="#626d65" font-size="12" font-family="inherit">' + labels + '</g><polygon points="' + coords[0].x + ',' + bottom + ' ' + path + ' ' + coords.at(-1).x + ',' + bottom + '" fill="' + color + '" opacity=".08"/><polyline points="' + path + '" fill="none" stroke="' + color + '" stroke-width="3" stroke-linejoin="round"/>' + circles + '</svg>';
  }

  function iconButton(label, action, id) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "icon-button";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.dataset[action] = id;
    button.innerHTML = icon(action);
    return button;
  }

  function element(tag, className, content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = content;
    return node;
  }

  function renderList() {
    const list = $("#entries");
    const records = entries.filter(entry => tab === "all" || entry.type === tab);
    list.replaceChildren();
    if (!records.length) {
      const kind = tab === "measure" ? "측정" : tab === "diary" ? "일기" : "성장";
      const action = tab === "diary" ? "diary" : "measure";
      const empty = document.createElement("div");
      empty.className = "empty-entries";
      empty.innerHTML = '<div class="empty-icon">' + icon(tab === "all" ? "leaf" : tab) + '</div><strong>아직 ' + kind + ' 기록이 없어요</strong><p>지호의 오늘을 첫 기록으로 남겨주세요.</p><button class="text-button" data-add="' + action + '">첫 ' + (tab === "diary" ? "일기 쓰기" : "측정 기록하기") + '</button>';
      list.append(empty);
      return;
    }
    for (const entry of records) {
      const item = document.createElement("article");
      item.className = "entry-list-item " + entry.type;
      const badge = document.createElement("span");
      badge.className = "entry-icon";
      badge.innerHTML = icon(entry.type);
      const copy = document.createElement("div");
      copy.className = "entry-copy";
      const typeLabel = entry.type === "measure" ? "신체 측정" : "성장 일기";
      const summary = entry.type === "measure" ? Object.keys(units).filter(key => hasMeasure(entry[key])).map(key => metricNames[key] + " " + formatNumber(entry[key]) + " " + units[key]).join(" · ") : entry.title;
      const meta = element("div", "entry-meta", formatDate(entry.date) + " · " + typeLabel);
      copy.append(meta, element("h3", "", summary));
      if (entry.note) copy.append(element("p", "", entry.note));
      const actions = document.createElement("div");
      actions.className = "entry-actions";
      actions.append(iconButton(summary + " 수정", "edit", entry.id), iconButton(summary + " 삭제", "remove", entry.id));
      item.append(badge, copy, actions);
      list.append(item);
    }
  }

  function render() {
    renderStats();
    renderChart();
    renderList();
  }

  function isCurrent(record) {
    const stored = localStorage.getItem(prefix + record.id);
    return stored !== null && JSON.stringify(canonical(JSON.parse(stored))) === JSON.stringify(canonical(record));
  }

  function openEditor(type, record) {
    const isMeasure = type === "measure";
    const title = (isMeasure ? "측정 기록" : "성장 일기") + (record ? " 수정" : isMeasure ? " 추가" : " 쓰기");
    dialog.innerHTML = '<form class="record-form"><div class="dialog-heading"><h2 id="record-dialog-title">' + title + '</h2><button type="button" class="icon-button" data-close aria-label="닫기">' + icon("close") + '</button></div><label class="field">기록 날짜<input required type="date" name="date" max="' + localDate() + '"></label>' +
      (isMeasure ? '<div class="field-grid"><label class="field">키 (cm)<input type="number" step="0.1" min="0.1" max="300" inputmode="decimal" name="height" placeholder="예: 80.5"></label><label class="field">몸무게 (kg)<input type="number" step="0.1" min="0.1" max="500" inputmode="decimal" name="weight" placeholder="예: 11.2"></label></div>' : '<label class="field">제목<input required name="title" maxlength="120" placeholder="오늘 기억하고 싶은 순간"></label>') +
      '<label class="field">' + (isMeasure ? "메모 (선택)" : "내용 (선택)") + '<textarea name="note" rows="4" maxlength="10000" placeholder="' + (isMeasure ? "함께 기억하고 싶은 내용을 적어주세요" : "지호의 하루는 어땠나요?") + '"></textarea></label><p class="form-error" role="alert" hidden></p><div class="dialog-actions"><button type="button" class="secondary-button" data-close>취소</button><button type="submit" class="primary-button">저장하기</button></div></form>';
    const form = dialog.querySelector("form");
    const fields = form.elements;
    fields.date.value = record?.date ?? localDate();
    fields.note.value = record?.note ?? "";
    if (isMeasure) {
      fields.height.value = record?.height ?? "";
      fields.weight.value = record?.weight ?? "";
    } else {
      fields.title.value = record?.title ?? "";
    }
    form.addEventListener("submit", event => {
      event.preventDefault();
      const errorBox = form.querySelector(".form-error");
      function fail(message, field) {
        errorBox.hidden = false;
        errorBox.textContent = message;
        if (field) field.focus();
      }
      const newRecord = {
        id: record?.id ?? (globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2)),
        createdAt: record?.createdAt ?? new Date().toISOString(),
        type, date: fields.date.value, note: fields.note.value.trim()
      };
      if (isMeasure) {
        newRecord.height = fields.height.value === "" ? null : fields.height.valueAsNumber;
        newRecord.weight = fields.weight.value === "" ? null : fields.weight.valueAsNumber;
        if (!hasMeasure(newRecord.height) && !hasMeasure(newRecord.weight)) {
          fail("키와 몸무게 중 하나 이상 입력해 주세요.", fields.height);
          return;
        }
      } else {
        newRecord.title = fields.title.value.trim();
        if (!newRecord.title) { fail("일기 제목을 입력해 주세요.", fields.title); return; }
      }
      try {
        if (record && !isCurrent(record)) {
          fail("이 기록이 다른 창에서 변경되었어요. 창을 닫고 목록을 확인해 주세요.");
          return;
        }
        localStorage.setItem(prefix + newRecord.id, JSON.stringify(newRecord));
      } catch {
        fail("기록을 저장할 수 없어요. 브라우저의 저장 공간을 확인해 주세요.");
        return;
      }
      if (tab !== "all" && tab !== type) selectButton("tab", type);
      if (isMeasure && !hasMeasure(newRecord[metric])) selectButton("metric", hasMeasure(newRecord.height) ? "height" : "weight");
      readRecords();
      render();
      dialog.close();
      notify("기록을 저장했어요.");
    });
    dialog.showModal();
  }

  function confirmDelete(record) {
    dialog.innerHTML = '<form class="record-form"><div class="dialog-heading"><h2 id="record-dialog-title">기록을 삭제할까요?</h2></div><p class="delete-summary"></p><p class="form-error" role="alert" hidden></p><div class="dialog-actions"><button type="button" class="secondary-button" autofocus data-close>취소</button><button type="submit" class="primary-button danger">삭제하기</button></div></form>';
    dialog.querySelector(".delete-summary").textContent = formatDate(record.date) + "에 남긴 " + (record.type === "measure" ? "측정 기록" : "성장 일기") + "이 삭제돼요.";
    dialog.querySelector("form").addEventListener("submit", event => {
      event.preventDefault();
      try {
        if (!isCurrent(record)) {
          const error = dialog.querySelector(".form-error");
          error.textContent = "이 기록이 다른 창에서 변경되었어요. 창을 닫고 목록을 확인해 주세요.";
          error.hidden = false;
          return;
        }
        localStorage.removeItem(prefix + record.id);
      } catch {
        const error = dialog.querySelector(".form-error");
        error.textContent = "기록을 삭제할 수 없어요. 잠시 후 다시 시도해 주세요.";
        error.hidden = false;
        return;
      }
      readRecords();
      render();
      dialog.close();
      notify("기록을 삭제했어요.");
    });
    dialog.showModal();
  }

  function selectButton(group, value) {
    if (group === "tab") tab = value;
    else metric = value;
    document.querySelectorAll("[data-" + group + "]").forEach(button => {
      const selected = button.dataset[group] === value;
      button.setAttribute("aria-pressed", String(selected));
      button.classList.toggle("active", selected);
    });
  }

  function backup() {
    readRecords();
    const file = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), records: entries }, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = "지호-성장기록-" + localDate() + ".json";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function importResult(message) {
    dialog.innerHTML = '<div class="record-form"><div class="dialog-heading"><h2 id="record-dialog-title">백업 불러오기</h2></div><p class="import-summary"></p><div class="dialog-actions"><button type="button" class="primary-button" data-close>확인</button></div></div>';
    dialog.querySelector(".import-summary").textContent = message;
    dialog.showModal();
  }

  function canonical(record) {
    const common = { id: record.id, type: record.type, date: record.date, createdAt: record.createdAt, note: record.note };
    return record.type === "diary" ? { ...common, title: record.title } : { ...common, height: record.height, weight: record.weight };
  }

  async function restore(file) {
    let records;
    try {
      const data = JSON.parse(await file.text());
      if (!data || data.version !== 1 || !Array.isArray(data.records) || !data.records.every(record => validRecord(record, record?.id))) {
        throw new Error("Invalid backup");
      }
      records = data.records.map(canonical);
    } catch {
      importResult("파일 형식을 확인해 주세요. 이 앱에서 내보낸 JSON 백업 파일을 선택해 주세요.");
      return;
    }

    const written = new Map();
    let duplicates = 0, conflicts = 0;
    try {
      for (const record of records) {
        const key = prefix + record.id;
        const previous = localStorage.getItem(key);
        const json = JSON.stringify(record);
        if (previous !== null) {
          let same = false;
          try { same = JSON.stringify(canonical(JSON.parse(previous))) === json; } catch { /* Preserve an unreadable local record. */ }
          if (same) duplicates++;
          else conflicts++;
          continue;
        }
        localStorage.setItem(key, json);
        written.set(key, json);
      }
    } catch {
      let remaining = written.size;
      for (const [key, json] of written) {
        try {
          if (localStorage.getItem(key) === json) localStorage.removeItem(key);
          remaining--;
        } catch { /* A storage permission change may also prevent rollback. */ }
      }
      readRecords();
      render();
      importResult("저장 공간을 확인한 후 다시 시도해 주세요." + (remaining ? " 일부 기록이 추가되었을 수 있어요." : ""));
      return;
    }
    readRecords();
    render();
    const messages = ["기록 " + written.size + "개를 추가했어요."];
    if (duplicates) messages.push("이미 같은 기록 " + duplicates + "개가 있어요.");
    if (conflicts) messages.push("내용이 다른 같은 ID의 기록 " + conflicts + "개는 기존 내용을 유지했어요.");
    importResult(messages.join(" "));
  }

  document.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    const data = button.dataset;
    if (data.add === "measure" || data.add === "diary") openEditor(data.add);
    else if (data.close !== undefined) dialog.close();
    else if (data.edit || data.remove) {
      const record = entries.find(entry => entry.id === (data.edit ?? data.remove));
      if (record) data.edit ? openEditor(record.type, record) : confirmDelete(record);
    } else if (data.tab) { selectButton("tab", data.tab); renderList(); }
    else if (data.metric) { selectButton("metric", data.metric); renderChart(); }
    else if (data.action === "backup") backup();
    else if (data.action === "restore") importFile.click();
  });

  window.addEventListener("storage", event => {
    if (!event.key || event.key.startsWith(prefix)) { readRecords(); render(); }
  });

  readRecords();
  render();
})();
