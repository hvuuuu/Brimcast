// ===== Brimcast Điều khiển =====
(() => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    // Gửi chạm lần lượt. Khi wifi chậm, các điểm giữa đường vuốt được gộp lại
    // để không dồn trễ; điểm đặt tay và nhấc tay luôn được giữ.
    const send = window.postJson;
    const queue = [];
    let busy = false;
    let down = false;
    async function pump() {
        if (busy) return;
        busy = true;
        while (queue.length) {
            const item = queue.shift();
            await send('/touch', item.touch);
            item.done();
        }
        busy = false;
    }
    window.postJson = (path, body) => {
        if (path !== '/touch') return send(path, body);
        return new Promise((done) => {
            const move = body.type === 'contact' && down;
            down = body.type === 'contact';
            const last = queue[queue.length - 1];
            if (move && last && last.move) {
                last.touch = body;
                const before = last.done;
                last.done = () => { before(); done(); };
            } else {
                queue.push({ touch: body, move, done });
            }
            pump();
        });
    };

    // Vị trí theo tỉ lệ 0..1 của hình đang hiện, đúng cả khi xoay ngang
    const at = (fx, fy) => {
        const r = canvas.getBoundingClientRect();
        return touchCoords({ clientX: r.left + fx * r.width, clientY: r.top + fy * r.height });
    };
    const touch = (type, p) => window.postJson('/touch', { type, x: p.x, y: p.y });
    let gesture = Promise.resolve();
    const drag = (x0, y0, x1, y1, ms, hold = 0) => {
        gesture = gesture.then(async () => {
            endWheel();
            const steps = Math.max(4, Math.round(ms / 16));
            await touch('contact', at(x0, y0));
            for (let i = 1; i <= steps; i++) {
                await sleep(16);
                await touch('contact', at(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps));
            }
            if (hold) await sleep(hold);
            await touch('release', at(x1, y1));
        });
        return gesture;
    };
    const back = () => drag(0.002, 0.5, 0.7, 0.5, 180);
    const recents = () => drag(0.5, 0.998, 0.5, 0.55, 260, 450);
    const home = () => window.postJson('/button', { name: 'home', state: 'press' });

    // Lăn chuột = kéo ngón tay. Giữ yên một chút trước khi nhấc để trang không trôi tiếp.
    const LOW = 0.12, HIGH = 0.88;
    const clamp = (v) => Math.min(HIGH, Math.max(LOW, v));
    let wheel = null;
    function endWheel() {
        if (!wheel) return;
        clearTimeout(wheel.timer);
        touch('release', at(wheel.x, wheel.y));
        wheel = null;
    }
    canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        if (e.ctrlKey || activePointer !== null) return;
        const r = canvas.getBoundingClientRect();
        const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? r.height : 1;
        const side = e.shiftKey && !e.deltaX;
        const dx = -(side ? e.deltaY : e.deltaX) * unit / r.width;
        const dy = side ? 0 : -e.deltaY * unit / r.height;
        const cx = clamp((e.clientX - r.left) / r.width);
        const cy = clamp((e.clientY - r.top) / r.height);
        // Hết chỗ kéo thì nhấc tay, đặt lại từ phía đối diện
        if (wheel && (wheel.x + dx < 0.04 || wheel.x + dx > 0.96 || wheel.y + dy < 0.06 || wheel.y + dy > 0.94)) endWheel();
        if (!wheel) {
            wheel = {
                x: Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? Math.min(cx, 0.5) : Math.max(cx, 0.5)) : cx,
                y: Math.abs(dy) >= Math.abs(dx) ? (dy > 0 ? Math.min(cy, 0.5) : Math.max(cy, 0.5)) : cy,
                timer: 0,
            };
            touch('contact', at(wheel.x, wheel.y));
        }
        wheel.x = Math.min(0.96, Math.max(0.04, wheel.x + dx));
        wheel.y = Math.min(0.94, Math.max(0.06, wheel.y + dy));
        touch('contact', at(wheel.x, wheel.y));
        clearTimeout(wheel.timer);
        wheel.timer = setTimeout(endWheel, 140);
    }, { passive: false });
    canvas.addEventListener('pointerdown', endWheel, true);
    window.addEventListener('blur', endWheel);

    // Nút bên hông chuột = quay lại, nút giữa = đa nhiệm
    window.addEventListener('mousedown', (e) => { if (e.button === 1 || e.button === 3) e.preventDefault(); });
    window.addEventListener('mouseup', (e) => {
        if (e.button === 3) { e.preventDefault(); back(); }
        if (e.button === 1 && e.target === canvas) { e.preventDefault(); recents(); }
    });

    // Ctrl trái gửi thành Cmd để Ctrl+C, V, X, A, Z chạy như trên Windows
    CODE_TO_HID.ControlLeft = CODE_TO_HID.MetaLeft;
    delete CTRL_HOTKEYS.s;

    document.getElementById('brand').textContent = 'Brimcast Điều khiển';
    document.querySelector('#kb-indicator span').textContent = 'đang gõ vào iPhone';
    const row = document.getElementById('bottom-row');
    row.textContent = '';
    const button = (text, title, run) => {
        const b = document.createElement('button');
        b.className = 'btn';
        b.type = 'button';
        b.textContent = text;
        b.title = title;
        b.addEventListener('click', () => { run(); canvas.focus({ preventScroll: true }); });
        row.append(b);
    };
    button('Quay lại', 'Nút bên hông chuột', back);
    button('Home', 'Chuột phải', home);
    button('Đa nhiệm', 'Nút giữa chuột', recents);
    button('Thông báo', 'Kéo từ mép trên', () => drag(0.2, 0.002, 0.2, 0.6, 220));
    button('Trung tâm điều khiển', 'Kéo từ góc trên bên phải', () => drag(0.93, 0.002, 0.93, 0.5, 220));
    button('Khoá', 'Khoá hoặc mở màn hình', () => window.postJson('/button', { name: 'lock', state: 'press' }));
    button('Xoay', 'Xoay iPhone', () => document.getElementById('rotate-right').click());
    // Kèm số hình cao nhất, vì màn hình đứng yên thì iPhone gửi rất ít
    let peak = 0;
    new MutationObserver(() => {
        const now = parseFloat(fpsEl.textContent);
        if (fpsEl.textContent.includes('cao nhất') || Number.isNaN(now)) return;
        peak = Math.max(peak, now);
        fpsEl.textContent = `${Math.round(now)} fps, cao nhất ${Math.round(peak)}`;
    }).observe(fpsEl, { childList: true });
    canvas.focus({ preventScroll: true });
})();
