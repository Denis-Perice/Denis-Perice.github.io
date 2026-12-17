(() => {
    const map = document.getElementById("phase");
    const selection = document.getElementById("selection");
    const status = document.getElementById("status");
    const save = document.getElementById("save");
    const full = document.getElementById("full");
    const reset = document.getElementById("reset");
    if (!phaseData) {
        document.querySelector("main").hidden = true;
        document.querySelector(".tools").hidden = true;
        status.textContent = "The phase diagram data is currently unavailable.";
        return;
    }
    let active, target, loadingTimer, scheduled = false;

    function nearest(axis, value) {
        let lo = 0, hi = axis.length - 1;
        while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (axis[mid] < value) lo = mid;
            else hi = mid;
        }
        return Math.abs(value-axis[lo]) <= Math.abs(value-axis[hi]) ? lo : hi;
    }

    function show(cell) {
        const { number } = phasePlots;
        selection.replaceChildren(...phasePlots.readout(cell));
        map.setAttribute("aria-description", `Density ${number(cell.rho)}, order parameter ${number(cell.alpha)}, condensate fraction ${number(cell.fraction)}, energy ${number(cell.energy, 6)}`);
        phasePlots.draw(cell);
        save.disabled = false;
        status.hidden = true;
    }

    // Sample the pointer once per frame. A slow tile must never block a
    // subsequent selection that's already in memory.
    async function update() {
        scheduled = false;
        const point = target;
        loadingTimer ??= setTimeout(() => {
            status.textContent = "Loading saved grid point…";
            status.hidden = false;
        }, 160);
        try {
            const cell = await phaseData.read(point.row, point.col);
            if (point !== target || !cell) return;
            active = cell;
            show(cell);
        } catch (error) {
            if (point !== target) return;
            console.error(error);
            status.textContent = "Could not load this grid point. Select it again to retry.";
            status.hidden = false;
            target = undefined;
        } finally {
            if (point === target || !target) {
                clearTimeout(loadingTimer);
                loadingTimer = undefined;
            }
        }
    }

    function select(row, col) {
        row = Math.max(0, Math.min(phaseGrid.mu.length-1, row));
        col = Math.max(0, Math.min(phaseGrid.x.length-1, col));
        if (row === target?.row && col === target?.col) return;
        target = { row, col };
        if (!scheduled) {
            scheduled = true;
            requestAnimationFrame(update);
        }
    }

    function center() {
        select(Math.floor(phaseGrid.mu.length/2), Math.floor(phaseGrid.x.length/2));
    }

    function pointAt(event) {
        const point = phasePlots.position(event);
        if (!point) return;
        select(nearest(phaseGrid.mu, point[0]), nearest(phaseGrid.x, point[1]));
    }

    function step(event) {
        if (event.key === "Home") {
            event.preventDefault();
            center();
            return;
        }
        const directions = { ArrowLeft: [0,-1], ArrowRight: [0,1], ArrowDown: [-1,0], ArrowUp: [1,0] };
        const direction = directions[event.key];
        if (!target || !direction) return;
        event.preventDefault();
        const stride = event.shiftKey ? 10 : 1;
        select(target.row + direction[0]*stride, target.col + direction[1]*stride);
    }

    function resize() {
        phasePlots.drawMap();
        if (active) phasePlots.draw(active);
    }

    function download() {
        const panel = document.querySelector("main");
        const rect = panel.getBoundingClientRect();
        const output = document.createElement("canvas");
        const scale = window.devicePixelRatio || 1;
        output.width = Math.round(rect.width * scale);
        output.height = Math.round(rect.height * scale);
        const ctx = output.getContext("2d");
        ctx.scale(scale, scale);
        ctx.fillStyle = "#241f1f";
        ctx.fillRect(0, 0, rect.width, rect.height);
        for (const canvas of panel.querySelectorAll("canvas")) {
            const box = canvas.getBoundingClientRect();
            ctx.drawImage(canvas, box.x-rect.x, box.y-rect.y, box.width, box.height);
        }
        const box = selection.getBoundingClientRect();
        phasePlots.label(ctx, phasePlots.readout(active), box.x-rect.x+box.width/2,
            box.y-rect.y+box.height/2, parseFloat(getComputedStyle(selection).fontSize), "center", box.width);
        output.toBlob(blob => {
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob);
            a.download = "phase-diagram.png";
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        });
    }

    async function start() {
        const [indices] = await Promise.all([phaseData.map(), phasePlots.ready]);
        phasePlots.setMap(indices);
        document.getElementById("hint").title =
            `p = ${phaseGrid.precision} · ${phaseGrid.x.length} × ${phaseGrid.mu.length} grid · ${phaseGrid.source.length} curve samples`;
        resize();
        center();
        new ResizeObserver(resize).observe(document.querySelector("main"));
        map.addEventListener("pointermove", pointAt);
        map.addEventListener("pointerdown", pointAt);
        map.addEventListener("keydown", step);
        reset.addEventListener("click", center);
        save.addEventListener("click", download);
        if (document.fullscreenEnabled) {
            full.hidden = false;
            full.addEventListener("click", async () => {
                try {
                    if (document.fullscreenElement) await document.exitFullscreen();
                    else await document.documentElement.requestFullscreen();
                } catch {
                    const message = "Full screen is unavailable in this browser.";
                    status.textContent = message;
                    status.hidden = false;
                    setTimeout(() => {
                        if (status.textContent === message) status.hidden = true;
                    }, 3000);
                }
            });
            document.addEventListener("fullscreenchange", () => {
                full.querySelector("span").textContent = document.fullscreenElement ? "Exit full screen" : "Full screen";
            });
        }
    }

    start().catch(error => {
        console.error(error);
        status.textContent = "Unable to open the saved data. Check the explorer files and use a current browser.";
    });
})();
