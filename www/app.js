// 문의를 화면 이동 없이 보낸다. 실패하면 쓴 내용이 그대로 남는다.
(function () {
  var form = document.getElementById('form'), say = document.getElementById('say'), done = document.getElementById('done');
  if (!form || !window.fetch || !window.AbortController) return;
  var button = form.querySelector('button'), label = button.textContent, busy = false;

  // 같은 문의를 다시 눌러도 메일이 두 통 가지 않게 하는 표. 내용을 고치면 새로 만든다.
  function newToken() {
    var bytes = crypto.getRandomValues(new Uint8Array(16));
    form.elements.token.value = Array.from(bytes, function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  newToken();
  form.addEventListener('input', function () { if (!busy) newToken(); });

  function fail(message) {
    say.textContent = message + ' 쓰신 내용은 그대로 있습니다.';
    say.hidden = false;
    say.scrollIntoView({ block: 'nearest' });
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (busy) return;
    var body = new FormData(form), stop = new AbortController();
    var timer = setTimeout(function () { stop.abort(); }, 80000);
    busy = true; button.disabled = true; button.textContent = '보내는 중입니다'; say.hidden = true;
    form.querySelectorAll('input,textarea,select').forEach(function (el) { el.disabled = true; });
    fetch(form.getAttribute('action'), { method: 'POST', body: body, headers: { Accept: 'application/json' }, signal: stop.signal })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (data.ok !== true || !data.number) { fail(data.message || '보내지 못했습니다.'); return; }
        document.getElementById('number').textContent = data.number;
        form.reset(); newToken(); form.hidden = true; done.hidden = false; done.focus();
      })
      .catch(function () { fail('접수됐는지 확인하지 못했습니다. 다시 보내기를 눌러주세요. 이미 접수됐다면 두 번 가지 않습니다.'); })
      .finally(function () {
        clearTimeout(timer); busy = false; button.disabled = false; button.textContent = say.hidden ? label : '다시 보내기';
        form.querySelectorAll('input,textarea,select').forEach(function (el) { el.disabled = false; });
      });
  });
  document.getElementById('again').addEventListener('click', function () { done.hidden = true; form.hidden = false; form.elements.name.focus(); });
})();

// 첫 화면: 우리 아이를 고르면 장면에 나타나고, 시간을 누르면 그 아이를 따라간다. 글자를 먼저 보여준 뒤에 3D를 불러오고, 문제가 생기면 사진으로 바꾼다.
var priceOf = {};   // 엑셀에서 읽은 요금. { '하루/작은 강아지': '30000' }
(function () {
  // 시간마다 나오는 문장. 셋을 적으면 성격 차례대로, 하나만 적으면 모두 같다.
  var DAY = [
    { at: '8:30', name: '등원', 강아지: ['문 앞에서 귀와 눈, 발바닥을 살피고 들여보냅니다. 어젯밤 잘 잤는지도 여쭙니다.'], 고양이: ['이동장째 고양이 방으로 들어갑니다. 문을 열어두고 스스로 나올 때까지 기다립니다.'] },
    { at: '10:00', name: '놀기', 강아지: ['몸집이 비슷한 친구들과 뜁니다. 20분마다 불러서 물을 먹이고 쉬게 합니다.', '뛰지 않아도 됩니다. 나무 그늘에 엎드려 있다가 마음이 나면 걷습니다.', '울타리 안 조용한 마당에서 선생님과 둘이 냄새부터 맡습니다.'], 고양이: ['캣타워와 선반을 오르내립니다. 높은 곳부터 차지하고 나면 장난감을 꺼냅니다.', '볕 드는 창가에 자리를 둡니다. 마당을 내다보다가 졸기도 합니다.', '숨을 상자는 늘 열려 있습니다. 들어가 있으면 꺼내지 않습니다.'] },
    { at: '12:00', name: '밥', 강아지: ['가져오신 밥을 적어주신 만큼 줍니다. 그릇은 한 걸음씩 떼어 놓습니다.', '천천히 먹어도 그릇을 치우지 않습니다. 남긴 양은 알림장에 적습니다.', '옆이 보이지 않는 칸막이 자리에서 따로 먹습니다.'], 고양이: ['가져오신 밥을 적어주신 만큼 줍니다. 물그릇은 밥에서 멀리 둡니다.', '조금씩 나눠 먹는 아이는 그릇을 두 번에 나눠 놓습니다.', '상자에서 가까운 끝자리에 놓아두고 물러납니다.'] },
    { at: '13:30', name: '낮잠', 강아지: ['한 시간 반 동안 커튼을 치고 쉽니다. 잠이 안 오면 선생님 옆에 있어도 됩니다.', '늘 쓰던 방석에서 잡니다. 코를 골아도 깨우지 않습니다.', '구석 방석을 비워둡니다. 집에서 쓰던 담요를 깔아줍니다.'], 고양이: ['가장 높은 자리에서 잡니다. 이 시간에는 방에 드나들지 않습니다.', '창가 방석이 볕을 받아 따뜻합니다. 그대로 재웁니다.', '상자 안에서 잡니다. 앞을 지나다니지 않습니다.'] },
    { at: '15:30', name: '배우기', 강아지: ['다리를 건너면서 기다리는 것을 배웁니다. 10분 하고 쉽니다.', '앉아, 기다려, 이리 와를 10분씩 짧게 합니다.', '선생님 손에서 간식 받기부터 합니다. 먼저 만지지 않습니다.'], 고양이: ['낚싯대로 10분씩 사냥 놀이를 하고 간식으로 끝냅니다.', '빗질과 발톱 만지기에 조금씩 익숙해집니다. 싫어하면 멈춥니다.', '이동장 안에서 간식을 먹으며 이동장과 친해집니다.'] },
    { at: '18:00', name: '하원', 강아지: ['밥과 변, 낮잠, 오늘 친했던 아이를 적은 알림장을 드립니다.'], 고양이: ['이동장에 스스로 들어가면 하원합니다. 밥과 화장실 간 횟수를 적어드립니다.'] }
  ];
  var KINDS = ['강아지', '고양이'], SIZES = { 강아지: [['작아요', '7kg까지'], ['중간', '15kg까지'], ['커요', '15kg 넘음']], 고양이: [['아기', '한 살 전'], ['어른', '한 살부터'], ['어르신', '열 살부터']] };
  var MOODS = [['활발해요', '뛰기 좋아함'], ['느긋해요', '쉬기 좋아함'], ['낯가려요', '천천히 친해짐']], PRICE = ['작은 강아지', '중간 강아지', '큰 강아지'];   // 엑셀의 이름과 같아야 요금이 나온다.
  var COATS = { 흰색: '#fff', 갈색: '#c98343', 검정: '#453e40', 얼룩: 'linear-gradient(120deg,#f8f0e2 45%,#db8f3f 45% 72%,#5a4034 72%)' }, coats = Object.keys(COATS);
  var root = document.documentElement, $ = function (id) { return document.getElementById(id); };
  var canvas = $('cv'), form = $('form'), message = form.elements.message, nick = $('nick'), scene = null, kind = 0, size = 0, mood = 0, coat = 1, time = -1, filled = '';
  document.querySelectorAll('#ct article').forEach(function (a) { a.querySelectorAll('li').forEach(function (l) { priceOf[a.querySelector('h3').textContent + '/' + l.querySelector('b').textContent] = l.querySelector('.p').textContent.replace(/[,원]/g, ''); }); });
  function name() { return nick.value.trim(); }
  function child() { return { kind: KINDS[kind], size: size, mood: mood, coat: coats[coat], name: name() }; }
  function draw() {
    var sizes = SIZES[KINDS[kind]];
    [['kind', KINDS, kind], ['size', sizes, size], ['mood', MOODS, mood], ['coat', coats, coat], ['time', [['전체', '한눈에']].concat(DAY.map(function (d) { return [d.name, d.at]; })), time + 1]].forEach(function (x) {
      var box = $(x[0]);
      while (box.children.length < x[1].length) add(box, x[0], box.children.length);
      for (var i = 0; i < box.children.length; i++) {
        var b = box.children[i], v = x[1][i]; b.setAttribute('aria-pressed', String(i === x[2]));
        if (x[0] === 'coat') { if (!b.firstChild) { b.appendChild(document.createElement('i')).style.background = COATS[v]; b.setAttribute('aria-label', v); b.title = v; } }
        else if (typeof v === 'string') b.textContent = v; else { var s = document.createElement('small'); s.textContent = v[1]; b.textContent = v[0]; b.appendChild(s); if (x[0] === 'time' && i) b.insertBefore(s, b.firstChild); }
      }
    });
    $('top').classList.toggle('near', time >= 0 && root.classList.contains('d3'));   // 가까이 볼 때는 제목을 비켜준다.
    $('sizeName').textContent = kind ? '나이' : '크기';
    var text = time < 0 ? ['우리 아이를 고르고 시간을 눌러 보세요. 그 시간에 무엇을 하는지 따라갑니다.'] : DAY[time][KINDS[kind]]; $('line').textContent = text[text.length > 1 ? mood : 0];
    var p = String(priceOf['하루/' + (kind ? '고양이' : PRICE[size])] || '').replace(/,/g, ''); $('won').textContent = /^\d+$/.test(p) ? Number(p).toLocaleString('ko-KR') + '원' : '전화로 안내';
  }
  function add(box, k, i) {
    var b = document.createElement('button'); b.type = 'button';
    b.addEventListener('click', function () {
      if (k === 'time') { time = i - 1; if (scene) scene.step(time); }
      else { if (k === 'kind') { if (kind !== i) size = i; kind = i; } else if (k === 'size') size = i; else if (k === 'mood') mood = i; else coat = i; if (scene) scene.me(child()); if (time < 0) { time = 1; if (scene) scene.step(1); } }
      draw();
    }); box.appendChild(b);
  }
  window.redraw = draw;
  nick.addEventListener('input', function () { if (scene) scene.me(child()); });
  $('book').addEventListener('click', function () {
    var text = '아이 이름: ' + name() + '\n' + KINDS[kind] + ', ' + SIZES[KINDS[kind]][size].join(' (') + ')\n성격: ' + MOODS[mood][0] + '\n오고 싶은 날: \n예방접종 마지막으로 한 때: \n아픈 곳이나 먹는 약: ';
    if (!message.value || message.value === filled) { message.value = filled = text; form.elements.kind.value = KINDS[kind] + ' 하루'; message.dispatchEvent(new Event('input', { bubbles: true })); }
    $('ask').scrollIntoView();
  });
  // 미리 채운 글에 날짜를 적지 않으면 보내지 않는다.
  function check() { message.setCustomValidity(/오고 싶은 날:[ \t]*(\n|$)/.test(message.value) ? '오고 싶은 날을 적어 주세요.' : ''); }
  message.addEventListener('input', check); form.addEventListener('reset', function () { setTimeout(check); });
  $('kid').hidden = $('day').hidden = false; draw();   // 고르는 칸은 3D가 없어도 쓸 수 있다.
  function flat() { scene = null; root.classList.remove('d3'); draw(); }
  if (!root.classList.contains('d3')) return;
  function load() {
    var sign = '멍냥스쿨', font = document.fonts ? Promise.race([document.fonts.load('400 40px Jua', sign + '어서와우리아이').catch(function () {}), new Promise(function (r) { setTimeout(r, 2500); })]) : null;
    Promise.all([import('./scene.js'), font]).then(function (all) { return all[0].start(canvas, { still: matchMedia('(prefers-reduced-motion: reduce)').matches, onLost: flat, sign: sign }); }).then(function (s) { scene = canvas.scene = s; s.me(child()); if (time >= 0) s.step(time); canvas.classList.add('on'); }).catch(flat);
  }
  if (document.readyState === 'complete') load(); else addEventListener('load', load);
})();

// 엑셀 파일이나 구글 시트에 적은 가격과 소식을 보여준다. 읽지 못하면 index.html 에 적힌 내용이 그대로 남는다.
(function () {
  if (!window.fetch) return;
  var last = '';
  // 시트에 적힌 글은 태그로 해석하지 않고 글자로만 넣는다.
  function add(parent, tag, text, name) {
    var el = document.createElement(tag);
    if (text) el.textContent = text;
    if (name) el.className = name;
    parent.appendChild(el);
    return el;
  }
  function drawMenu(items) {
    var box = document.getElementById('ct'), groups = {}; box.textContent = ''; priceOf = {}; items.forEach(function (i) { priceOf[(i.group || '더 부탁하실 때') + '/' + i.name] = i.soldout ? '' : i.price; }); if (window.redraw) window.redraw();
    items.forEach(function (item) {
      var name = item.group || '더 부탁하실 때', list = groups['$' + name];
      if (!list) { var one = add(box, 'article'); add(one, 'h3', name); list = groups['$' + name] = add(one, 'ul'); }
      var li = add(list, 'li'), price = item.soldout ? '자리가 찼습니다' : /^[\d,]+$/.test(item.price) ? Number(item.price.replace(/,/g, '')).toLocaleString('ko-KR') + '원' : item.price;
      add(li, 'b', item.name); add(li, 'span', item.text, 'd'); add(li, 'span', price, 'p');
    });
  }
  function drawNews(items) {
    var section = document.getElementById('news'), box = section.querySelector('.two > div'), notice = document.getElementById('notice'), top = null;
    box.textContent = ''; section.hidden = !items.length;
    document.querySelector('header nav a[href="#news"]').hidden = !items.length;
    items.forEach(function (item) {
      var one = add(box, 'details'), head = add(one, 'summary', item.title);
      if (item.date) add(head, 'span', item.date);
      if (item.text) add(one, 'p', item.text);
      if (item.top && !top) top = { title: item.title, one: one };
    });
    notice.hidden = !top;
    if (top) { notice.textContent = top.title; notice.onclick = function () { top.one.open = true; }; }
  }
  function draw(data) {
    var now = JSON.stringify([data.menu, data.news]);
    if (now !== last) { last = now; if (data.menu) drawMenu(data.menu); if (data.news) drawNews(data.news); }
    return data;
  }
  function read(url) { return fetch(url, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(draw); }
  // 읽어 둔 내용을 먼저 보여준다. 구글 시트를 쓰고 1분이 지난 것이면 시트를 다시 읽는다.
  read('content.php').then(function (data) { if (data.more) return read('content.php?refresh=1'); }).catch(function () {});
})();
