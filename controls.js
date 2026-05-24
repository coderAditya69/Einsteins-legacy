(function () {
  var sandbox = window.RelativitySandbox || {};
  var physics = sandbox.physics || {};
  var renderers = sandbox.renderers || {};
  var addMass = physics.addMass;
  var createSimulationState = physics.createSimulationState;
  var emitPhotonBurst = physics.emitPhotonBurst;
  var launchOrbiter = physics.launchOrbiter;
  var launchParticle = physics.launchParticle;
  var resetSimulation = physics.resetSimulation;
  var setMaxMasses = physics.setMaxMasses;
  var strongestCurvature = physics.strongestCurvature;
  var createRelativityRenderer = renderers.createRelativityRenderer;
  var state = createSimulationState();
  var elements = {
    renderer: document.querySelector("#renderer"),
    hoverReadout: document.querySelector("#hover-readout"),
    placementHint: document.querySelector("#placement-hint"),
    massCount: document.querySelector("#mass-count"),
    bodyCount: document.querySelector("#body-count"),
    curvaturePeak: document.querySelector("#curvature-peak"),
    modeReadout: document.querySelector("#mode-readout"),
    massSlider: document.querySelector("#mass-slider"),
    massValue: document.querySelector("#mass-value"),
    maxMasses: document.querySelector("#max-masses"),
    maxMassesValue: document.querySelector("#max-masses-value"),
    bodyPickerButton: document.querySelector("#body-picker-button"),
    bodyPickerMenu: document.querySelector("#body-picker-menu"),
    speedSlider: document.querySelector("#speed-slider"),
    speedValue: document.querySelector("#speed-value"),
    physicsMode: document.querySelector("#physics-mode"),
    heatmapToggle: document.querySelector("#heatmap-toggle"),
    vectorsToggle: document.querySelector("#vectors-toggle"),
    ringsToggle: document.querySelector("#rings-toggle"),
    emitterX: document.querySelector("#emitter-x"),
    emitterXValue: document.querySelector("#emitter-x-value"),
    emitterY: document.querySelector("#emitter-y"),
    emitterYValue: document.querySelector("#emitter-y-value"),
    emitterAngle: document.querySelector("#emitter-angle"),
    emitterAngleValue: document.querySelector("#emitter-angle-value"),
    particleSpeed: document.querySelector("#particle-speed"),
    particleSpeedValue: document.querySelector("#particle-speed-value"),
    photonBurst: document.querySelector("#photon-burst"),
    photonBurstValue: document.querySelector("#photon-burst-value"),
    emitLight: document.querySelector("#emit-light"),
    launchProbe: document.querySelector("#launch-probe"),
    launchOrbiter: document.querySelector("#launch-orbiter"),
    resetSim: document.querySelector("#reset-sim")
  };
  var renderer = createRelativityRenderer({
    container: elements.renderer,
    state: state,
    hoverReadout: elements.hoverReadout
  });
  var bodyOptions = Array.prototype.slice.call(document.querySelectorAll(".picker-option"));

  state.selectedBodyLabel = "Star";
  renderer.setPlacementHandler(function (world) {
    addMass(state, world.x, world.y, state.pendingMass, { blackHole: state.pendingBlackHole });
    syncDashboard();
  });

  wireControls();
  syncDashboard();
  window.__relativitySandbox = { state: state, renderer: renderer };

  function wireControls() {
    elements.massSlider.addEventListener("input", function () {
      state.pendingMass = Number(elements.massSlider.value);
      elements.massValue.textContent = String(state.pendingMass);
    });

    elements.maxMasses.addEventListener("input", function () {
      var value = Number(elements.maxMasses.value);
      setMaxMasses(state, value);
      elements.maxMassesValue.textContent = String(value);
      syncDashboard();
    });

    elements.bodyPickerButton.addEventListener("click", function () {
      var isHidden = elements.bodyPickerMenu.hasAttribute("hidden");
      if (isHidden) {
        elements.bodyPickerMenu.removeAttribute("hidden");
      } else {
        elements.bodyPickerMenu.setAttribute("hidden", "");
      }
    });

    bodyOptions.forEach(function (option) {
      option.addEventListener("click", function () {
        var label = option.getAttribute("data-body");
        var mass = Number(option.getAttribute("data-mass"));
        var isBlackHole = option.getAttribute("data-black-hole") === "true";

        state.selectedBodyLabel = label;
        state.pendingMass = mass;
        state.pendingBlackHole = isBlackHole;
        elements.massSlider.value = String(mass);
        elements.massValue.textContent = String(mass);
        elements.bodyPickerButton.textContent = "Add celestial body: " + label;
        elements.placementHint.textContent = "Click the spacetime fabric to place a " + label + ".";
        elements.bodyPickerMenu.setAttribute("hidden", "");
      });
    });

    document.addEventListener("click", function (event) {
      if (!elements.bodyPickerMenu.contains(event.target) && event.target !== elements.bodyPickerButton) {
        elements.bodyPickerMenu.setAttribute("hidden", "");
      }
    });

    elements.speedSlider.addEventListener("input", function () {
      state.simulationSpeed = Number(elements.speedSlider.value);
      elements.speedValue.textContent = state.simulationSpeed.toFixed(2) + "x";
    });

    elements.physicsMode.addEventListener("change", function () {
      state.physicsMode = elements.physicsMode.value;
      syncDashboard();
    });

    elements.heatmapToggle.addEventListener("change", function () {
      state.visual.heatmap = elements.heatmapToggle.checked;
    });

    elements.vectorsToggle.addEventListener("change", function () {
      state.visual.showVectors = elements.vectorsToggle.checked;
    });

    elements.ringsToggle.addEventListener("change", function () {
      state.visual.showLensingRings = elements.ringsToggle.checked;
    });

    elements.emitterX.addEventListener("input", function () {
      state.emitter.x = Number(elements.emitterX.value);
      elements.emitterXValue.textContent = state.emitter.x.toFixed(1);
    });

    elements.emitterY.addEventListener("input", function () {
      state.emitter.y = Number(elements.emitterY.value);
      elements.emitterYValue.textContent = state.emitter.y.toFixed(1);
    });

    elements.emitterAngle.addEventListener("input", function () {
      var degrees = Number(elements.emitterAngle.value);
      state.emitter.angle = toRadians(degrees);
      elements.emitterAngleValue.textContent = degrees + " deg";
    });

    elements.particleSpeed.addEventListener("input", function () {
      state.emitter.particleSpeed = Number(elements.particleSpeed.value);
      elements.particleSpeedValue.textContent = state.emitter.particleSpeed.toFixed(1);
    });

    elements.photonBurst.addEventListener("input", function () {
      state.emitter.photonBurst = Number(elements.photonBurst.value);
      elements.photonBurstValue.textContent = String(state.emitter.photonBurst);
    });

    elements.emitLight.addEventListener("click", function () {
      if (!window.confirm("Do you want to emit a light beam through spacetime?")) {
        return;
      }

      emitPhotonBurst(state);
      syncDashboard();
    });

    elements.launchProbe.addEventListener("click", function () {
      launchParticle(state);
      syncDashboard();
    });

    elements.launchOrbiter.addEventListener("click", function () {
      launchOrbiter(state);
      syncDashboard();
    });

    elements.resetSim.addEventListener("click", function () {
      resetSimulation(state);
      syncDashboard();
    });

    window.setInterval(syncDashboard, 150);
  }

  function syncDashboard() {
    elements.massCount.textContent = String(state.masses.length);
    elements.bodyCount.textContent = String(state.bodies.length);
    elements.curvaturePeak.textContent = strongestCurvature(state).toFixed(2);
    elements.modeReadout.textContent = labelForMode(state.physicsMode);
  }

  function labelForMode(mode) {
    if (mode === "newtonian") {
      return "Newtonian";
    }

    if (mode === "compare") {
      return "Compare both";
    }

    return "Relativistic";
  }

  function toRadians(degrees) {
    return (degrees * Math.PI) / 180;
  }
})();
