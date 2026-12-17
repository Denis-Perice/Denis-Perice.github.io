// The palette, limits and panel arrangement follow the Python PhaseExplorer.
const phasePlots = (() => {
    if (typeof phaseGrid === "undefined") return;
    const grid = phaseGrid;
    const ink = "#e1f0f5", paper = "#241f1f";
    const red = "#ffb4b5", yellow = "#fffcb7", green = "#c4ffc2";
    const cyan = "#8ef9ff", purple = "#bfc9ff";
    const map = document.getElementById("phase");
    const raster = document.createElement("canvas");
    const background = document.createElement("canvas");
    let bounds;

    // Decode the self-contained MathJax SVGs once. No typesetting on pointer moves
    // and no external fonts or images that could prevent local PNG export.
    const math = {};
    const ready = Promise.all(Object.entries(phaseFormulas).map(async ([name, svg]) => {
        const image = new Image();
        image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
        image.alt = name === "mu" ? "μ" : name;
        await image.decode();
        math[name] = image;
    }));

    function number(value, digits = 4) {
        if (!Number.isFinite(value)) return "undefined";
        return String(Number(value.toPrecision(digits))).replaceAll("-", "−");
    }

    function readout(cell) {
        return [math.J, ` = ${number(cell.J, 6)}  ·  `, math.mu, ` = ${number(cell.mu, 6)}  ·  ${cell.phase}`];
    }

    function prepare(canvas) {
        const { width, height } = canvas.getBoundingClientRect();
        const ratio = window.devicePixelRatio || 1;
        const w = Math.round(width * ratio), h = Math.round(height * ratio);
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
        }
        const ctx = canvas.getContext("2d");
        ctx.setTransform(w / width, 0, 0, h / height, 0, 0);
        ctx.fillStyle = paper;
        ctx.fillRect(0, 0, width, height);
        return { ctx, width, height };
    }

    // Lay out text and equations as a single line, scaling both uniformly to fit.
    function label(ctx, content, x, y, size, align = "center", max = 10000) {
        ctx.fillStyle = ink;
        ctx.font = `${size}px "Times New Roman", Times, serif`;
        ctx.textBaseline = "middle";
        if (typeof content === "string" || typeof content === "number") {
            ctx.textAlign = align;
            ctx.fillText(content, x, y, max);
            return;
        }
        const parts = Array.isArray(content) ? content : [content];
        const widths = parts.map(part => part instanceof Image
            ? part.naturalWidth * size / 100 : ctx.measureText(part).width);
        const width = widths.reduce((a, b) => a + b, 0);
        const scale = Math.min(1, max / width);
        if (align === "center") x -= width * scale / 2;
        if (align === "right") x -= width * scale;
        ctx.textAlign = "left";
        ctx.font = `${size * scale}px "Times New Roman", Times, serif`;
        parts.forEach((part, i) => {
            const w = widths[i] * scale;
            if (part instanceof Image) {
                const h = part.naturalHeight * size * scale / 100;
                ctx.drawImage(part, x, y - h/2, w, h);
            } else {
                ctx.fillText(part, x, y);
            }
            x += w;
        });
    }

    function line(ctx, x1, y1, x2, y2, color = ink, width = 1) {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
    }

    function dot(ctx, x, y, color, radius = 4) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
    }

    function cross(ctx, x, y, radius) {
        line(ctx, x-radius, y-radius, x+radius, y+radius, green, 1.8);
        line(ctx, x-radius, y+radius, x+radius, y-radius, green, 1.8);
    }

    // The exported palette indices are in increasing μ order, with row zero at the bottom.
    function setMap(indices) {
        const w = raster.width = grid.x.length;
        const h = raster.height = grid.mu.length;
        if (indices.length !== w * h) throw new Error("Invalid phase map dimensions");
        const ctx = raster.getContext("2d");
        const image = ctx.createImageData(w, h);
        const colors = grid.colors.map(hex => parseInt(hex.slice(1), 16));
        colors.push(0x525252); // Masked values from the simulation's condensate_fraction.
        for (let row = 0; row < h; row++) {
            for (let col = 0; col < w; col++) {
                const color = colors[indices[row*w + col]];
                const offset = ((h-1-row)*w + col) * 4;
                image.data[offset] = color >> 16;
                image.data[offset+1] = (color >> 8) & 255;
                image.data[offset+2] = color & 255;
                image.data[offset+3] = 255;
            }
        }
        ctx.putImageData(image, 0, 0);
    }

    function drawMap() {
        // A tab can temporarily have no layout while it is hidden or resized.
        if (!map.clientWidth || !map.clientHeight) {
            bounds = undefined;
            return;
        }
        const { ctx, width, height } = prepare(map);
        const font = Math.max(12, Math.min(20, width / 29, height / 29));
        const size = Math.min(width - 4.8*font, height - 9.5*font);
        const left = (width-size)/2 + 1.3*font;
        const top = (height-size)/2 + 1.75*font;
        const bottom = top + size;
        const x = J => left + size * (J-grid.xMin) / (grid.xMax-grid.xMin);
        const y = mu => bottom - size * (mu-grid.muMin) / (grid.muMax-grid.muMin);
        bounds = { left, top, size, x, y };

        const barX = left + size * 0.05, barY = top - 3.6*font;
        const barWidth = size * 0.9;
        label(ctx, math.fraction, left+size/2, barY - 1.45*font, 1.35*font);
        grid.colors.forEach((color, i) => {
            ctx.fillStyle = color;
            ctx.fillRect(barX + barWidth*i/256, barY, barWidth/256 + 0.6, font);
        });
        ctx.strokeStyle = ink;
        ctx.strokeRect(barX, barY, barWidth, font);
        for (let i = 0; i <= 5; i++) {
            const pos = barX + i * barWidth / 5;
            line(ctx, pos, barY+font, pos, barY+font+4);
            label(ctx, (i/5).toFixed(1), pos, barY+2*font, font);
        }
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(raster, left, top, size, size);
        ctx.imageSmoothingEnabled = true;
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, top, size, size);
        ctx.clip();
        // Analytic Mott lobe outlines, including the partially visible top lobe.
        ctx.strokeStyle = "black";
        ctx.lineWidth = 1.1;
        for (let n = 1; n <= Math.ceil(grid.muMax); n++) {
            ctx.beginPath();
            for (let i = 0; i < grid.boundaryPoints; i++) {
                const t = Math.PI * i / (grid.boundaryPoints-1);
                const r = Math.cos(t);
                const J = Math.sin(t)**2 / (2*n+1 + Math.sqrt(4*n*(n+1) + r*r));
                ctx.lineTo(x(J), y(n - 0.5 + J/2 + r/2));
            }
            ctx.stroke();
        }
        line(ctx, left, y(0), left+size, y(0), "black");
        ctx.restore();
        ctx.strokeStyle = ink;
        ctx.strokeRect(left, top, size, size);
        for (let i = 0; i <= 5; i++) {
            const value = grid.xMin + (grid.xMax-grid.xMin)*i/5;
            line(ctx, x(value), bottom, x(value), bottom+5);
            label(ctx, number(value), x(value), bottom+font*1.1, font);
        }
        for (let mu = Math.ceil(grid.muMin); mu <= grid.muMax; mu++) {
            line(ctx, left-5, y(mu), left, y(mu));
            label(ctx, mu, left-10, y(mu), font, "right");
        }
        label(ctx, math.mu, left - 2.5*font, top+size/2, 1.28*font);
        label(ctx, math.J, left+size/2, bottom+2.3*font, 1.2*font);
        background.width = map.width;
        background.height = map.height;
        background.getContext("2d").drawImage(map, 0, 0);
    }

    function mark(J, mu) {
        const ctx = map.getContext("2d");
        ctx.save();
        ctx.resetTransform();
        ctx.drawImage(background, 0, 0);
        ctx.restore();
        const x = bounds.x(J), y = bounds.y(mu);
        for (const [color, width] of [["white", 5], ["black", 2]]) {
            line(ctx, x-9, y, x+9, y, color, width);
            line(ctx, x, y-9, x, y+9, color, width);
        }
    }

    function position(event) {
        if (!bounds) return null;
        const rect = map.getBoundingClientRect();
        const u = (event.clientX - rect.left - bounds.left) / bounds.size;
        const v = 1 - (event.clientY - rect.top - bounds.top) / bounds.size;
        if (u < 0 || u > 1 || v < 0 || v > 1) return null;
        return [v * (grid.muMax-grid.muMin) + grid.muMin, u * (grid.xMax-grid.xMin) + grid.xMin];
    }

    function axes(id, xmin, xmax, ymin, ymax, step, xLabel) {
        const canvas = document.getElementById(id);
        const { ctx, width, height } = prepare(canvas);
        const f = Math.max(12, Math.min(19, width/26, height/19));
        const left = f * (id === "state" ? 4.05 : 2.85);
        const right = width - 0.85*f, top = 2.65*f, bottom = height - 3.2*f;
        const x = n => left + (n-xmin) * (right-left)/(xmax-xmin);
        const y = n => bottom - (n-ymin) * (bottom-top)/(ymax-ymin);
        const title = canvas.getAttribute("aria-label");
        label(ctx, id === "energy" ? [title + "  ", math.shifted] : title,
              width/2, f*1.07, f*1.22, "center", width-6);
        for (let i = Math.ceil(ymin/step); i <= Math.floor(ymax/step); i++) {
            const value = i*step;
            line(ctx, left, y(value), right, y(value), "#504a4a", 0.75);
            line(ctx, left-4, y(value), left, y(value));
            label(ctx, number(value), left-8, y(value), f, "right");
        }
        ctx.strokeStyle = ink;
        ctx.strokeRect(left, top, right-left, bottom-top);
        if (xLabel) label(ctx, xLabel, (left+right)/2, height-f*0.65, 1.12*f);
        function tick(value, text = value, size = f) {
            line(ctx, x(value), bottom, x(value), bottom+4);
            label(ctx, text, x(value), bottom+f*(xLabel ? 1.08 : 1.72), size);
        }
        return {ctx, f, left, top, right, bottom, x, y, tick};
    }

    function statePlot(cell) {
        const {ctx, f, left, top, right, bottom, x, y, tick} =
            axes("state", -0.5, grid.cutoff+0.5, 0, 1.12, 0.2, ["Occupation ", math.n]);
        const step = Math.max(1, Math.ceil((grid.cutoff+1) / 9));
        const width = (x(1)-x(0))*0.78;
        const radius = Math.max(2, Math.min(f*0.25, width*0.4));
        const delta = cell.mu - cell.J;
        const nearest = Math.round(delta);
        const n0 = Math.max(0, cell.mu === cell.J + nearest ? nearest : Math.ceil(delta));
        let coherent = Math.exp(-cell.rho/2);
        for (let n = 0; n <= grid.cutoff; n++) {
            if (n % step === 0) tick(n);
            ctx.fillStyle = red;
            ctx.fillRect(x(n)-width/2, y(cell.psi[n]), width, bottom-y(cell.psi[n]));
            dot(ctx, x(n), y(n === n0 ? 1 : 0), yellow, radius);
            if (n > 0) coherent *= Math.sqrt(cell.rho / n);
            cross(ctx, x(n), y(coherent), radius);
        }
        ctx.save();
        ctx.translate(0.7*f, (top+bottom)/2);
        ctx.rotate(-Math.PI/2);
        label(ctx, math.amplitude, 0, 0, f*1.13);
        ctx.restore();
        const legend = right - Math.min((right-left)*0.42, 8.5*f);
        const items = [["MI  ", math.mott], ["SF  ", math.coherent],
                       ["Ground state  ", math.state]];
        items.forEach((text, i) => {
            const yy = top + f*(1.12 + i*1.54);
            if (i === 0) dot(ctx, legend, yy, yellow, f/4);
            if (i === 1) cross(ctx, legend, yy, f/4);
            if (i === 2) {
                ctx.fillStyle = red;
                ctx.fillRect(legend-f*0.48, yy-f*0.26, f*0.96, f*0.52);
            }
            label(ctx, text, legend+0.8*f, yy, f*1.05, "left", right-legend-1.1*f);
        });
    }

    function observables(cell) {
        const max = Math.max(1, 1.45*grid.observableMax);
        const {ctx, f, left, top, bottom, x, y, tick} = axes("observables", -0.5, 2.5, 0, max, 1);
        const width = (x(1)-x(0))*0.8;
        const labels = [math.rho0, math.alpha0, math.fraction];
        [cell.rho, cell.alpha, cell.fraction].forEach((value, i) => {
            const h = y(Number.isFinite(value) ? value : 0);
            ctx.fillStyle = [red, yellow, green][i];
            ctx.fillRect(x(i)-width/2, h, width, bottom-h);
            label(ctx, number(value), x(i), h-f*0.75, f);
            tick(i, labels[i], 1.26*f);
        });
        label(ctx, [math.energy, " = " + number(cell.energy, 6)], left+f*0.7, top+f, f*1.05, "left");
        if (!Number.isFinite(cell.fraction)) {
            label(ctx, "Vacuum: condensate fraction undefined", left+f*0.7, top+f*2.35, f, "left");
        }
    }

    function curve(cell, response) {
        const max = grid.source.at(-1);
        const {ctx, f, x, y, tick, top, bottom, left} = response
            ? axes("response", 0, max, 0, grid.responseMax, 0.5, math.alpha)
            : axes("energy", 0, max, grid.energyMin, grid.energyMax, 0.5, math.alpha);
        for (let i = 0; i <= max; i += 0.5) tick(i, i.toFixed(1));
        if (response) {
            const keyX = left + f*0.7;
            line(ctx, keyX, top+f, keyX+2*f, top+f, green, 2);
            label(ctx, math.response, keyX+2.55*f, top+f, f, "left");
            ctx.setLineDash([6, 4]);
            line(ctx, x(0), y(0), x(max), y(max), "#a49fa0", 1.5);
            line(ctx, keyX, top+2.3*f, keyX+2*f, top+2.3*f, "#a49fa0", 1.5);
            ctx.setLineDash([]);
            label(ctx, math.alpha, keyX+2.55*f, top+2.45*f, f, "left");
        }
        const data = response ? cell.response : cell.shifted;
        ctx.beginPath();
        for (let i = 0; i < data.length; i++) ctx.lineTo(x(grid.source[i]), y(data[i]));
        ctx.strokeStyle = response ? green : cyan;
        ctx.lineWidth = 2;
        ctx.stroke();
        const fixed = x(cell.alpha);
        line(ctx, fixed, top, fixed, bottom, purple+"90", 2.5);
        dot(ctx, fixed, y(response ? cell.m : cell.minimum), purple, f*0.32);
    }

    function draw(cell) {
        if (!bounds) return;
        mark(cell.J, cell.mu);
        statePlot(cell);
        observables(cell);
        curve(cell, true);
        curve(cell, false);
    }
    return { ready, setMap, drawMap, position, draw, number, readout, label };
})();
