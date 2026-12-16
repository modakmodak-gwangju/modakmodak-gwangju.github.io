// ============================================================
// 여섯 번 동안 모은 카드로 인증서 그림을 그립니다.
// ============================================================

// 글자를 정한 너비에 맞춰 여러 줄로 나눕니다
function wrapLines(ctx, text, maxWidth) {
  const lines = [];
  let line = "";
  // 띄어쓰기 단위로 나누되, 한 단어가 너무 길면 글자 단위로 끊습니다
  const pieces = String(text).split(" ").flatMap((word) => (ctx.measureText(word).width > maxWidth ? [...word] : [`${word} `]));
  pieces.forEach((piece) => {
    if (line && ctx.measureText((line + piece).trim()).width > maxWidth) {
      lines.push(line.trim());
      line = piece;
    } else {
      line += piece;
    }
  });
  if (line.trim()) lines.push(line.trim());
  return lines;
}

// 가운데 정렬로 여러 줄을 그리고 전체 높이를 돌려줍니다. paint 가 false 면 높이만 잽니다
function drawWrapped(ctx, text, centerX, y, maxWidth, lineHeight, paint = true) {
  let lines = wrapLines(ctx, text, maxWidth);
  // 마지막 줄에 한 낱말만 남지 않도록, 줄 수가 늘지 않는 만큼 너비를 좁혀 줄 길이를 고르게 합니다
  for (let width = maxWidth - 20; lines.length > 1 && width > maxWidth / 2; width -= 20) {
    const next = wrapLines(ctx, text, width);
    if (next.length > lines.length) break;
    lines = next;
  }
  if (paint) lines.forEach((item, index) => ctx.fillText(item, centerX, y + index * lineHeight));
  return lines.length * lineHeight;
}

// 그림을 불러옵니다. 불러오지 못하면 null 을 돌려줘 그림 없이 진행하게 합니다
function loadImage(src) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

// 낱말 뒤에 '과/와', '을/를' 가운데 맞는 것을 붙입니다 (받침이 있는지로 정합니다)
function withParticle(word, hasFinal, noFinal) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return word + (code >= 0 && code <= 11171 && code % 28 ? hasFinal : noFinal);
}

// 인증서에 들어갈 글을 카드에서 모읍니다
function certificateTexts() {
  const item = (number, key) => (current.answers[number] || {})[key] || "";
  const titles = [item(3, "title1"), item(3, "title2")].filter(Boolean);
  // 놓쳐서 아쉬운 가치로 바꿨으면 두 번째 가치 대신 넣습니다. 같은 가치가 두 번 들어가지는 않게 합니다
  const values = [...new Set([item(4, "value1"), item(6, "missed") || item(4, "value2")].filter(Boolean))];
  // "판을 짜는 사람, / 웃음을 터뜨리는 사람이며," 처럼 강점마다 한 줄씩 이어지게 만듭니다
  const strengths = titles.map((title, i) => (i === titles.length - 1 ? `${title}이며,` : `${title},`));
  const value = values.length === 2 ? `${withParticle(values[0], "과", "와")} ${withParticle(values[1], "을", "를")} 지키는 사람입니다.`
    : values.length ? `${withParticle(values[0], "을", "를")} 지키는 사람입니다.` : "";
  return { record: item(5, "record"), strengths, value, rares: [item(2, "rare1"), item(2, "rare2")].filter(Boolean), finished: (current.done[SESSIONS.length] || {}).at || todayKST() };
}

// 캔버스에 인증서를 그립니다
async function drawCertificate(canvas) {
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height, center = W / 2;
  const serif = 'Hahmlet, "Pretendard Variable", serif';
  const ink = "#33211a", soft = "#7a6455", seal = "#a5330b";
  const text = certificateTexts();
  // 글꼴은 글자 묶음별로 나뉘어 내려옵니다. 인증서에 쓰일 글자를 모두 받은 뒤에 그려야 글자 모양이 고릅니다
  // 글꼴을 받지 못해도 휴대폰의 기본 명조로 그려서, 인증서가 비지 않게 합니다
  const all = `기록 인증서 님 이 사람은 함께한 사람 중 유일하게 세 사람이 보고 인정했습니다 년월일·,.“”0123456789${SITE.name}${SITE.program}${current.name}${current.team.name}${text.record}${text.strengths.join("")}${text.value}${text.rares.join("")}`;
  await Promise.allSettled([document.fonts.load(`700 60px ${serif}`, all), document.fonts.load(`400 30px ${serif}`, all)]);
  const logo = await loadImage("logo.png");

  // 종이 바탕과 가는 테두리
  ctx.fillStyle = "#fbf1e4";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, W - 96, H - 96);
  ctx.textAlign = "center";

  // 한 줄(또는 여러 줄)을 정한 크기와 색으로 그리고, 다음 글의 세로 위치를 돌려줍니다. paint 가 false 면 높이만 잽니다
  const write = (value, y, { size = 34, bold = false, color = ink, gap = 1.6, width = W - 240 } = {}, paint = true) => {
    ctx.font = `${bold ? 700 : 400} ${size}px ${serif}`;
    ctx.fillStyle = color;
    return y + drawWrapped(ctx, value, center, y + size * gap * 0.72, width, size * gap, paint);
  };

  // 가운데 글: 기록 이름이 가장 크고, 그 아래에 강점, 가치, 희귀 경험이 옵니다. k 는 글자를 줄이는 비율
  const body = (top, k, paint) => {
    let y = write(`${current.name} 님의 기록`, top, { size: 34 * Math.max(k, 0.85), color: soft }, paint) + 14 * k;
    y = write(text.record, y, { size: 78 * k, bold: true, color: seal, gap: 1.34, width: W - 170 }, paint) + 44 * k;
    if (text.strengths.length || text.value) {
      y = write("이 사람은", y, { size: 28 * k, color: soft }, paint) + 4 * k;
      text.strengths.forEach((line) => { y = write(line, y, { size: 36 * k }, paint); });
      y = write(text.value, y, { size: 36 * k }, paint);
    }
    if (text.rares.length) {
      y = write("함께한 사람 중 유일하게", y + 36 * k, { size: 28 * k, color: soft }, paint) + 4 * k;
      text.rares.forEach((rare) => { y = write(rare, y, { size: 36 * k }, paint); });
    }
    return y - top;
  };

  // 위쪽 이름표
  write(`${SITE.year} ${SITE.name} · ${SITE.program}`, 112, { size: 28, color: soft });
  write("기록 인증서", 160, { size: 46, bold: true });
  // 가운데 글이 넘치면 들어갈 때까지 글자를 조금씩 줄이고, 남는 높이는 위아래로 나눕니다
  const top = 284, bottom = H - 410;
  let k = 1;
  while (body(0, k, false) > bottom - top && k > 0.5) k -= 0.04;
  body(top + Math.max(0, bottom - top - body(0, k, false)) * 0.42, k, true);

  // 아래쪽: 팀, 날짜, 도장처럼 찍은 로고. 글의 길이와 관계없이 늘 같은 자리에 둡니다
  write("함께한 세 사람이 보고 인정했습니다", H - 376, { size: 28, color: soft });
  write(current.team.name, H - 328, { size: 34, bold: true });
  const [year, month, day] = text.finished.split("-").map(Number);
  write(`${year}년 ${month}월 ${day}일`, H - 270, { size: 28, color: soft });
  if (logo) {
    const size = 128, y = H - 208;
    ctx.save();
    ctx.beginPath();
    ctx.arc(center, y + size / 2, size / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(logo, center - size / 2, y, size, size);
    ctx.restore();
  }
}

// 인증서 화면을 그립니다: 인증서 그림과 저장 단추
async function renderCertificate() {
  const view = document.querySelector("#team-view");
  view.innerHTML = `<div class="cert-view"><button type="button" class="text-button" id="back">목록으로</button>
    <canvas id="certificate" width="1080" height="1620" role="img" aria-label="${escapeHtml(current.name)} 님의 기록 인증서. ${escapeHtml((current.answers[5] || {}).record || "")}"></canvas>
    <button type="button" class="button wide" id="download" disabled>인증서를 그리는 중…</button></div>`;
  view.querySelector("#back").addEventListener("click", renderDashboard);
  window.scrollTo(0, 0);
  const canvas = view.querySelector("#certificate");
  const button = view.querySelector("#download");
  await drawCertificate(canvas);
  button.disabled = false;
  button.textContent = "그림으로 저장";
  button.addEventListener("click", () => canvas.toBlob((blob) => saveImage(blob, `모닥모닥_기록인증서_${current.name}.png`), "image/png"));
}

// 그림을 저장합니다. 휴대폰에서는 공유 창을 열어 사진첩이나 카톡으로 바로 보낼 수 있게 하고, 안 되면 파일로 내려받습니다
async function saveImage(blob, name) {
  const file = new File([blob], name, { type: "image/png" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      // 공유 창을 닫은 것이면 그대로 끝내고, 열지 못한 것이면 아래에서 내려받습니다
      if (error.name === "AbortError") return;
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
