(function () {
  function createRelativityRenderer(options) {
    return createCanvasRenderer(options);
  }

  function createCanvasRenderer(options) {
    var physics = window.RelativitySandbox.physics;
    var advanceSimulation = physics.advanceSimulation;
    var curvatureStrengthAt = physics.curvatureStrengthAt;
    var surfaceHeightAt = physics.surfaceHeightAt;
    var container = options.container;
    var state = options.state;
    var hoverReadout = options.hoverReadout;

    container.innerHTML = "";

    var canvas = document.createElement("canvas");
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    canvas.style.cursor = "crosshair";
    container.appendChild(canvas);

    var context = canvas.getContext("2d");
    var pointer = { active: false, x: 0, y: 0 };
    var placementHandler = function () {};
    var animationFrame = 0;
    var lastTimestamp = performance.now();

    resize();
    draw();

    canvas.addEventListener("pointermove", handlePointerMove);
    canvas.addEventListener("pointerleave", handlePointerLeave);
    canvas.addEventListener("pointerdown", handlePointerDown);
    canvas.addEventListener("contextmenu", preventDefault);
    window.addEventListener("resize", resize);

    animationFrame = window.requestAnimationFrame(renderFrame);

    return {
      setPlacementHandler: function (handler) {
        placementHandler = handler;
      },
      destroy: function () {
        window.cancelAnimationFrame(animationFrame);
        canvas.removeEventListener("pointermove", handlePointerMove);
        canvas.removeEventListener("pointerleave", handlePointerLeave);
        canvas.removeEventListener("pointerdown", handlePointerDown);
        canvas.removeEventListener("contextmenu", preventDefault);
        window.removeEventListener("resize", resize);
      }
    };

    function preventDefault(event) {
      event.preventDefault();
    }

    function resize() {
      var width = Math.max(1, container.clientWidth);
      var height = Math.max(1, container.clientHeight);
      var ratio = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    function handlePointerMove(event) {
      var world = screenToWorld(event.clientX, event.clientY);
      var curvature = curvatureStrengthAt(state, world.x, world.y);

      pointer.active = true;
      pointer.x = world.x;
      pointer.y = world.y;
      hoverReadout.textContent =
        "x " +
        world.x.toFixed(2) +
        " | y " +
        world.y.toFixed(2) +
        " | curvature " +
        curvature.toFixed(2);
    }

    function handlePointerLeave() {
      pointer.active = false;
      hoverReadout.textContent = "Move across the mesh to inspect local curvature.";
    }

    function handlePointerDown(event) {
      if (event.button !== 0) {
        return;
      }

      placementHandler(screenToWorld(event.clientX, event.clientY));
    }

    function renderFrame(now) {
      var deltaSeconds = (now - lastTimestamp) / 1000;
      lastTimestamp = now;

      advanceSimulation(state, deltaSeconds);
      draw();

      animationFrame = window.requestAnimationFrame(renderFrame);
    }

    function draw() {
      var width = canvas.clientWidth;
      var height = canvas.clientHeight;

      context.clearRect(0, 0, width, height);
      drawBackdrop(width, height);
      drawHeatmap();
      drawFabric();
      drawReferenceRing();
      drawMasses();
      drawBodies();
      drawEmitter();
      drawHoverMarker();
    }

    function drawBackdrop(width, height) {
      var glow = context.createRadialGradient(
        width * 0.5,
        height * 0.24,
        18,
        width * 0.5,
        height * 0.62,
        width * 0.52
      );
      glow.addColorStop(0, "rgba(120, 223, 230, 0.10)");
      glow.addColorStop(0.6, "rgba(14, 44, 60, 0.22)");
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");

      context.fillStyle = glow;
      context.fillRect(0, 0, width, height);
    }

    function drawHeatmap() {
      var steps;
      var cell;
      var xi;
      var yi;
      var x0;
      var y0;
      var x1;
      var y1;
      var curvature;
      var p0;
      var p1;
      var p2;
      var p3;

      if (!state.visual.heatmap) {
        return;
      }

      steps = 12;
      cell = state.worldSize / steps;

      for (xi = 0; xi < steps; xi += 1) {
        for (yi = 0; yi < steps; yi += 1) {
          x0 = -state.bounds + xi * cell;
          y0 = -state.bounds + yi * cell;
          x1 = x0 + cell;
          y1 = y0 + cell;
          curvature = curvatureStrengthAt(state, x0 + cell * 0.5, y0 + cell * 0.5);

          if (curvature < 0.03) {
            continue;
          }

          p0 = project(x0, y0, surfaceHeightAt(state, x0, y0));
          p1 = project(x1, y0, surfaceHeightAt(state, x1, y0));
          p2 = project(x1, y1, surfaceHeightAt(state, x1, y1));
          p3 = project(x0, y1, surfaceHeightAt(state, x0, y1));

          context.beginPath();
          context.moveTo(p0.x, p0.y);
          context.lineTo(p1.x, p1.y);
          context.lineTo(p2.x, p2.y);
          context.lineTo(p3.x, p3.y);
          context.closePath();
          context.fillStyle = colorForCurvature(curvature, 0.14 + curvature * 0.22);
          context.fill();
        }
      }
    }

    function drawFabric() {
      var lineSteps = 24;
      var sampleCount = 28;
      var spacing = state.worldSize / lineSteps;
      var lineIndex;
      var fixed;

      context.lineJoin = "round";
      context.lineCap = "round";

      for (lineIndex = 0; lineIndex <= lineSteps; lineIndex += 1) {
        fixed = -state.bounds + lineIndex * spacing;
        drawFabricLine(fixed, true, sampleCount);
        drawFabricLine(fixed, false, sampleCount);
      }
    }

    function drawFabricLine(fixed, fixedIsX, sampleCount) {
      var points = [];
      var totalCurvature = 0;
      var index;
      var other;
      var x;
      var y;
      var z;
      var averageCurvature;
      var emphasis;

      for (index = 0; index <= sampleCount; index += 1) {
        other = -state.bounds + (index / sampleCount) * state.worldSize;
        x = fixedIsX ? fixed : other;
        y = fixedIsX ? other : fixed;
        z = surfaceHeightAt(state, x, y);

        points.push(project(x, y, z));
        totalCurvature += curvatureStrengthAt(state, x, y);
      }

      averageCurvature = totalCurvature / points.length;
      emphasis = Math.abs(fixed) < 0.01 ? 1.9 : 1.1;

      context.beginPath();
      context.moveTo(points[0].x, points[0].y);

      for (index = 1; index < points.length; index += 1) {
        context.lineTo(points[index].x, points[index].y);
      }

      context.shadowBlur = 9;
      context.shadowColor = colorForCurvature(averageCurvature, 0.36);
      context.strokeStyle = colorForCurvature(Math.max(0.18, averageCurvature), 0.84);
      context.lineWidth = emphasis;
      context.stroke();
      context.shadowBlur = 0;
    }

    function drawReferenceRing() {
      var center = project(0, 0, -7.8);
      var rx = projectedRadius(state.bounds * 0.82);
      var ry = rx * 0.34;

      context.beginPath();
      context.ellipse(center.x, center.y, rx, ry, 0, 0, Math.PI * 2);
      context.strokeStyle = "rgba(240, 187, 99, 0.22)";
      context.lineWidth = 1.2;
      context.stroke();
    }

    function drawMasses() {
      var i;
      var source;
      var surfaceZ;
      var center;
      var horizonRadius;
      var lensRadius;
      var radius;

      for (i = 0; i < state.masses.length; i += 1) {
        source = state.masses[i];
        surfaceZ = surfaceHeightAt(state, source.x, source.y);
        center = project(
          source.x,
          source.y,
          surfaceZ + (source.type === "black-hole" ? -0.14 : 0.3)
        );

        if (source.type === "black-hole") {
          horizonRadius = projectedRadius(source.horizonRadius);
          lensRadius = projectedRadius(source.lensRadius);

          context.beginPath();
          context.fillStyle = "#05070d";
          context.ellipse(center.x, center.y, horizonRadius * 0.82, horizonRadius * 0.42, 0, 0, Math.PI * 2);
          context.fill();

          context.beginPath();
          context.strokeStyle = "rgba(255, 127, 99, 0.95)";
          context.lineWidth = 2;
          context.ellipse(center.x, center.y, horizonRadius, horizonRadius * 0.52, 0, 0, Math.PI * 2);
          context.stroke();

          if (state.visual.showLensingRings) {
            context.beginPath();
            context.strokeStyle = "rgba(127, 223, 225, 0.68)";
            context.lineWidth = 1.3;
            context.ellipse(center.x, center.y, lensRadius, lensRadius * 0.52, 0, 0, Math.PI * 2);
            context.stroke();
          }
        } else {
          radius = Math.max(4.5, source.mass * 0.1);

          context.beginPath();
          context.fillStyle = "#f0bb63";
          context.arc(center.x, center.y, radius, 0, Math.PI * 2);
          context.fill();

          context.beginPath();
          context.strokeStyle = "rgba(255, 240, 205, 0.8)";
          context.lineWidth = 1.2;
          context.arc(center.x, center.y, radius + 1.5, 0, Math.PI * 2);
          context.stroke();
        }
      }
    }

    function drawBodies() {
      var i;
      var body;
      var first;
      var point;
      var radius;
      var speed;
      var dx;
      var dy;
      var tip;
      var index;

      for (i = 0; i < state.bodies.length; i += 1) {
        body = state.bodies[i];

        if (body.trail.length >= 2) {
          context.beginPath();
          first = project(body.trail[0].x, body.trail[0].y, body.trail[0].z);
          context.moveTo(first.x, first.y);

          for (index = 1; index < body.trail.length; index += 1) {
            point = project(body.trail[index].x, body.trail[index].y, body.trail[index].z);
            context.lineTo(point.x, point.y);
          }

          context.setLineDash(body.ghost ? [6, 5] : []);
          context.strokeStyle = hexToRgba(body.color, body.kind === "photon" ? 0.95 : 0.88);
          context.lineWidth = body.kind === "photon" ? 2.1 : 1.7;
          context.stroke();
          context.setLineDash([]);
        }

        point = project(body.x, body.y, body.z);
        radius = body.kind === "photon" ? 3.4 : 4.3;

        context.beginPath();
        context.fillStyle = hexToRgba(body.color, body.ghost ? 0.62 : 1);
        context.arc(point.x, point.y, radius, 0, Math.PI * 2);
        context.fill();

        if (body.kind === "particle" && state.visual.showVectors) {
          speed = Math.hypot(body.vx, body.vy) || 1;
          dx = (body.vx / speed) * 1.2;
          dy = (body.vy / speed) * 1.2;
          tip = project(body.x + dx, body.y + dy, body.z);

          context.beginPath();
          context.moveTo(point.x, point.y);
          context.lineTo(tip.x, tip.y);
          context.strokeStyle = hexToRgba(body.color, 0.85);
          context.lineWidth = 1.5;
          context.stroke();
        }
      }
    }

    function drawEmitter() {
      var z = surfaceHeightAt(state, state.emitter.x, state.emitter.y) + 0.08;
      var center = project(state.emitter.x, state.emitter.y, z);
      var tip = project(
        state.emitter.x + Math.cos(state.emitter.angle) * 1.8,
        state.emitter.y + Math.sin(state.emitter.angle) * 1.8,
        z
      );

      context.beginPath();
      context.strokeStyle = "rgba(127, 223, 225, 0.92)";
      context.lineWidth = 1.5;
      context.arc(center.x, center.y, 8, 0, Math.PI * 2);
      context.stroke();

      context.beginPath();
      context.moveTo(center.x, center.y);
      context.lineTo(tip.x, tip.y);
      context.strokeStyle = "rgba(240, 187, 99, 0.95)";
      context.lineWidth = 2;
      context.stroke();
    }

    function drawHoverMarker() {
      var z;
      var point;

      if (!pointer.active) {
        return;
      }

      z = surfaceHeightAt(state, pointer.x, pointer.y);
      point = project(pointer.x, pointer.y, z);

      context.beginPath();
      context.strokeStyle = "rgba(255, 255, 255, 0.9)";
      context.lineWidth = 1.2;
      context.arc(point.x, point.y, 6, 0, Math.PI * 2);
      context.stroke();
    }

    function project(x, y, z) {
      var width = canvas.clientWidth;
      var height = canvas.clientHeight;
      var scale = Math.min(width / 46, height / 24);
      var centerX = width * 0.5;
      var centerY = height * 0.68;

      return {
        x: centerX + (x - y) * scale * 0.82,
        y: centerY + (x + y) * scale * 0.28 - z * scale * 1.88
      };
    }

    function screenToWorld(clientX, clientY) {
      var rect = canvas.getBoundingClientRect();
      var width = canvas.clientWidth;
      var height = canvas.clientHeight;
      var scale = Math.min(width / 46, height / 24);
      var centerX = width * 0.5;
      var centerY = height * 0.68;
      var sx = clientX - rect.left;
      var sy = clientY - rect.top;
      var px = (sx - centerX) / (scale * 0.82);
      var py = (sy - centerY) / (scale * 0.28);

      return {
        x: clamp((px + py) * 0.5, -state.bounds, state.bounds),
        y: clamp((py - px) * 0.5, -state.bounds, state.bounds)
      };
    }

    function projectedRadius(worldRadius) {
      var width = canvas.clientWidth;
      var height = canvas.clientHeight;
      var scale = Math.min(width / 46, height / 24);

      return worldRadius * scale * 0.82;
    }
  }

  function colorForCurvature(curvature, alpha) {
    var normalized = clamp(curvature, 0, 1);
    var rgb;

    if (normalized < 0.5) {
      rgb = lerpRgb([19, 62, 82], [79, 211, 217], normalized / 0.5);
    } else {
      rgb = lerpRgb([79, 211, 217], [240, 187, 99], (normalized - 0.5) / 0.5);
    }

    return "rgba(" + rgb[0] + ", " + rgb[1] + ", " + rgb[2] + ", " + alpha + ")";
  }

  function hexToRgba(hex, alpha) {
    var sanitized = hex.replace("#", "");
    var size = sanitized.length === 3 ? 1 : 2;
    var values = [];
    var index;
    var slice;

    for (index = 0; index < sanitized.length; index += size) {
      slice = sanitized.slice(index, index + size);
      values.push(parseInt(size === 1 ? slice + slice : slice, 16));
    }

    return "rgba(" + values[0] + ", " + values[1] + ", " + values[2] + ", " + alpha + ")";
  }

  function lerpRgb(start, end, amount) {
    return start.map(function (component, index) {
      return Math.round(component + (end[index] - component) * amount);
    });
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  window.RelativitySandbox = window.RelativitySandbox || {};
  window.RelativitySandbox.renderers = {
    createRelativityRenderer: createRelativityRenderer
  };
})();
