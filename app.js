/* WiFi Assist AI — offline-first encrypted Wi-Fi vault.
   Passwords are encrypted and stored locally in this browser.
   This app does not scan nearby networks or connect automatically.
*/

(() => {
  "use strict";

  const STORAGE_KEY = "wifi-assist-ai-vault-v1";
  const PBKDF2_ITERATIONS = 310000;

  const $ = (id) => document.getElementById(id);

  const state = {
    key: null,
    salt: null,
    networks: [],
    selectedId: null,
    toastTimer: null,
    installPrompt: null
  };

  const views = {
    setup: $("setupView"),
    unlock: $("unlockView"),
    active: $("activeView")
  };

  function showToast(message) {
    const toast = $("toast");
    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(state.toastTimer);

    state.toastTimer = setTimeout(() => {
      toast.classList.remove("show");
    }, 2600);
  }

  function setVaultView(view) {
    Object.entries(views).forEach(([name, element]) => {
      element.classList.toggle("hidden", name !== view);
    });

    const locked = view !== "active";

    $("vaultState").textContent = locked ? "LOCKED" : "UNLOCKED";

    $("vaultState").style.color = locked
      ? "var(--gold2)"
      : "var(--green)";

    $("vaultHeading").textContent =
      view === "setup"
        ? "Activate your vault"
        : view === "unlock"
          ? "Unlock your vault"
          : "Your saved networks";

    $("addPanel").classList.toggle("hidden", view !== "active");
  }

  function hasVault() {
    return Boolean(localStorage.getItem(STORAGE_KEY));
  }

  function toBase64(bytes) {
    let binary = "";

    bytes.forEach((byte) => {
      binary += String.fromCharCode(byte);
    });

    return btoa(binary);
  }

  function fromBase64(value) {
    const binary = atob(value);

    return Uint8Array.from(binary, character =>
      character.charCodeAt(0)
    );
  }

  async function deriveKey(passphrase, salt) {
    const material = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(passphrase),
      "PBKDF2",
      false,
      ["deriveKey"]
    );

    return crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt,
        iterations: PBKDF2_ITERATIONS,
        hash: "SHA-256"
      },
      material,
      {
        name: "AES-GCM",
        length: 256
      },
      false,
      ["encrypt", "decrypt"]
    );
  }

  async function encryptVault(networks, key) {
    const iv = crypto.getRandomValues(new Uint8Array(12));

    const clearText = new TextEncoder().encode(
      JSON.stringify(networks)
    );

    const cipherText = await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv
      },
      key,
      clearText
    );

    return {
      version: 1,
      kdf: "PBKDF2-SHA256",
      iterations: PBKDF2_ITERATIONS,
      salt: state.salt,
      iv: toBase64(iv),
      data: toBase64(new Uint8Array(cipherText))
    };
  }

  async function persistVault() {
    if (!state.key) {
      throw new Error("Unlock the vault first.");
    }

    const encrypted = await encryptVault(
      state.networks,
      state.key
    );

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(encrypted)
    );
  }

  async function createVault(passphrase) {
    const salt = crypto.getRandomValues(
      new Uint8Array(16)
    );

    state.salt = toBase64(salt);

    state.key = await deriveKey(passphrase, salt);

    state.networks = [];

    await persistVault();

    setVaultView("active");

    renderNetworks();
  }

  async function unlockVault(passphrase, envelopeOverride) {
    const envelope =
      envelopeOverride ||
      JSON.parse(localStorage.getItem(STORAGE_KEY));

    if (
      !envelope ||
      envelope.version !== 1 ||
      !envelope.salt ||
      !envelope.iv ||
      !envelope.data
    ) {
      throw new Error("Unsupported Wi-Fi vault.");
    }

    if (
      envelope.kdf !== "PBKDF2-SHA256" ||
      !Number.isInteger(envelope.iterations) ||
      envelope.iterations < 100000 ||
      envelope.iterations > 2000000
    ) {
      throw new Error("Invalid vault encryption settings.");
    }

    const salt = fromBase64(envelope.salt);

    const key = await deriveKey(passphrase, salt);

    const clearText = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: fromBase64(envelope.iv)
      },
      key,
      fromBase64(envelope.data)
    );

    const networks = JSON.parse(
      new TextDecoder().decode(clearText)
    );

    if (!Array.isArray(networks)) {
      throw new Error("Vault data is damaged.");
    }

    state.key = key;
    state.salt = envelope.salt;

    state.networks = networks.filter(network =>
      network &&
      typeof network.ssid === "string" &&
      typeof network.id === "string"
    );

    setVaultView("active");

    renderNetworks();
  }

  function lockVault() {
    state.key = null;
    state.salt = null;
    state.networks = [];
    state.selectedId = null;

    $("masterPassword").value = "";
    $("wifiPasswordInput").value = "";
    $("searchInput").value = "";

    setVaultView(hasVault() ? "unlock" : "setup");

    renderNetworks();
  }

  function renderNetworks() {
    const list = $("networkList");

    list.replaceChildren();

    const query = $("searchInput")
      .value
      .trim()
      .toLocaleLowerCase();

    const networks = state.networks.filter(network =>
      `${network.ssid} ${network.note || ""}`
        .toLocaleLowerCase()
        .includes(query)
    );

    $("savedCount").textContent =
      `${state.networks.length} saved ${
        state.networks.length === 1
          ? "network"
          : "networks"
      }`;

    $("emptyState").classList.toggle(
      "hidden",
      networks.length !== 0
    );

    networks
      .sort((a, b) => a.ssid.localeCompare(b.ssid))
      .forEach(network => {
        const card = document.createElement("button");

        card.type = "button";
        card.className = "network-card";

        card.setAttribute(
          "aria-label",
          `Open saved network ${network.ssid}`
        );

        const symbol = document.createElement("span");

        symbol.className = "network-symbol";
        symbol.textContent = "⌁";

        const meta = document.createElement("span");

        meta.className = "network-meta";

        const name = document.createElement("strong");

        name.textContent = network.ssid;

        const detail = document.createElement("span");

        detail.textContent =
          network.note ||
          network.security ||
          "Saved Wi-Fi network";

        meta.append(name, detail);

        const arrow = document.createElement("span");

        arrow.className = "network-arrow";
        arrow.textContent = "→";

        card.append(symbol, meta, arrow);

        card.addEventListener("click", () => {
          openNetwork(network.id);
        });

        list.append(card);
      });
  }

  function openNetwork(id) {
    const network = state.networks.find(
      item => item.id === id
    );

    if (!network) return;

    state.selectedId = id;

    $("dialogSsid").textContent = network.ssid;

    $("dialogNote").textContent = [
      network.security,
      network.note
    ].filter(Boolean).join(" · ");

    $("dialogPassword").textContent =
      network.password
        ? "••••••••••"
        : "No password saved";

    $("revealButton").textContent = "Show";

    $("dialogPassword").dataset.visible = "false";

    $("networkDialog").showModal();
  }

  function selectedNetwork() {
    return state.networks.find(
      network => network.id === state.selectedId
    );
  }

  async function copyText(text, label) {
    try {
      if (
        navigator.clipboard &&
        window.isSecureContext
      ) {
        await navigator.clipboard.writeText(text);
      } else {
        const temporary =
          document.createElement("textarea");

        temporary.value = text;

        temporary.setAttribute("readonly", "");

        temporary.style.position = "fixed";
        temporary.style.opacity = "0";

        document.body.append(temporary);

        temporary.select();

        const copied = document.execCommand("copy");

        temporary.remove();

        if (!copied) {
          throw new Error(
            "Clipboard unavailable. Select and copy manually."
          );
        }
      }

      showToast(
        `${label} copied. Paste it in your Wi-Fi settings.`
      );

    } catch (error) {
      showToast(error.message || "Could not copy.");
    }
  }

  function showGuide(device) {
    const message =
      device === "android"
        ? "On Android: open Settings → Network & internet (or Connections) → Internet / Wi-Fi. Choose the network name. Paste your saved password when asked and tap Connect."
        : "On Chromebook: select the time/battery area at the bottom-right → Wi-Fi. Choose your network name. Paste your saved password and select Connect.";

    $("dialogGuide").textContent = message;

    $("assistantMessage").textContent = message;

    if (!$("networkDialog").open) {
      showToast(
        "Connection steps shown below the assistant."
      );
    }
  }

  function showHelp(topic) {
    const messages = {
      android:
        "Android: Open Settings → Network & internet or Connections → Wi-Fi. Select your network, paste its saved password and tap Connect.",

      chromebook:
        "Chromebook: Select the time/battery area at the bottom-right → Wi-Fi. Select your network and paste its saved password.",

      security:
        "Your network details are encrypted using AES-GCM. Your master password is not stored or uploaded. Keep an encrypted backup. Your master password cannot be recovered if lost."
    };

    $("assistantMessage").textContent =
      messages[topic] || "Choose a help topic.";
  }

  function exportBackup() {
    const data = localStorage.getItem(STORAGE_KEY);

    if (!data) {
      return showToast(
        "There is no vault backup to export yet."
      );
    }

    const blob = new Blob([data], {
      type: "application/json"
    });

    const url = URL.createObjectURL(blob);

    const anchor = document.createElement("a");

    anchor.href = url;

    anchor.download =
      `wifi-assist-encrypted-backup-${new Date()
        .toISOString()
        .slice(0, 10)}.json`;

    document.body.append(anchor);

    anchor.click();

    anchor.remove();

    URL.revokeObjectURL(url);

    showToast(
      "Encrypted backup exported. Keep it private."
    );
  }

  async function importBackup(file) {
    if (!file) return;

    if (
      hasVault() &&
      !window.confirm(
        "Importing this backup will replace the current vault. Continue?"
      )
    ) {
      $("importInput").value = "";
      return;
    }

    try {
      const text = await file.text();

      const envelope = JSON.parse(text);

      const passphrase = window.prompt(
        "Enter the master password used for this backup:"
      );

      if (!passphrase) return;

      await unlockVault(passphrase, envelope);

      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(envelope)
      );

      showToast("Encrypted backup imported.");

    } catch (error) {
      showToast(
        "Import failed. Check the file and master password."
      );

      console.error("Backup import failed:", error);

    } finally {
      $("importInput").value = "";
    }
  }

  function updateConnectionStatus() {
    const pill = $("networkStatus");

    const online = navigator.onLine;

    pill.classList.toggle("offline", !online);

    pill.lastChild.textContent =
      online
        ? " Browser online"
        : " Browser offline";

    pill.title =
      "This shows browser connectivity, not nearby Wi-Fi networks.";
  }

  function bindEvents() {

    $("setupForm").addEventListener(
      "submit",
      async event => {
        event.preventDefault();

        const password = $("newMasterPassword").value;

        if (password.length < 10) {
          return showToast(
            "Use at least 10 characters for your master password."
          );
        }

        if (
          password !== $("confirmMasterPassword").value
        ) {
          return showToast(
            "The master passwords do not match."
          );
        }

        try {
          await createVault(password);

          $("newMasterPassword").value = "";
          $("confirmMasterPassword").value = "";

          showToast("Vault activated and encrypted.");

        } catch (error) {
          showToast(
            "Could not activate the vault. Use HTTPS."
          );

          console.error(error);
        }
      }
    );

    $("unlockForm").addEventListener(
      "submit",
      async event => {
        event.preventDefault();

        try {
          await unlockVault($("masterPassword").value);

          $("masterPassword").value = "";

          showToast("Vault unlocked.");

        } catch (error) {
          showToast(
            "Unable to unlock. Check your master password."
          );
        }
      }
    );

    $("lockButton").addEventListener("click", () => {
      lockVault();

      showToast("Vault locked.");
    });

    $("searchInput").addEventListener(
      "input",
      renderNetworks
    );

    $("networkForm").addEventListener(
      "submit",
      async event => {
        event.preventDefault();

        if (!state.key) {
          return showToast(
            "Unlock the vault before saving a network."
          );
        }

        const ssid = $("ssidInput").value.trim();

        const password =
          $("wifiPasswordInput").value;

        const security =
          $("securityInput").value;

        const note =
          $("noteInput").value.trim();

        if (!ssid) {
          return showToast(
            "Enter the Wi-Fi network name."
          );
        }

        if (
          security !== "Open network" &&
          !password
        ) {
          return showToast(
            "Enter the Wi-Fi password or choose Open network."
          );
        }

        if (
          security === "Open network" &&
          password
        ) {
          return showToast(
            "Clear the password for an open network."
          );
        }

        const duplicate = state.networks.find(
          network =>
            network.ssid.toLocaleLowerCase() ===
            ssid.toLocaleLowerCase()
        );

        if (
          duplicate &&
          !window.confirm(
            `A network named "${duplicate.ssid}" already exists. Replace it?`
          )
        ) {
          return;
        }

        const record = {
          id: duplicate?.id || crypto.randomUUID(),
          ssid,
          password,
          security,
          note,
          updatedAt: new Date().toISOString()
        };

        state.networks = duplicate
          ? state.networks.map(network =>
              network.id === duplicate.id
                ? record
                : network
            )
          : [...state.networks, record];

        try {
          await persistVault();

          $("networkForm").reset();

          renderNetworks();

          showToast(
            "Network saved in your encrypted vault."
          );

        } catch (error) {
          showToast(
            "Could not save the network. Check browser storage."
          );

          console.error(error);
        }
      }
    );

    $("revealButton").addEventListener(
      "click",
      () => {
        const network = selectedNetwork();

        if (!network) return;

        const visible =
          $("dialogPassword").dataset.visible === "true";

        $("dialogPassword").textContent =
          visible
            ? (
                network.password
                  ? "••••••••••"
                  : "No password saved"
              )
            : (
                network.password ||
                "No password saved"
              );

        $("dialogPassword").dataset.visible =
          String(!visible);

        $("revealButton").textContent =
          visible ? "Show" : "Hide";
      }
    );

    $("copyNameButton").addEventListener(
      "click",
      () => {
        const network = selectedNetwork();

        if (network) {
          copyText(network.ssid, "Network name");
        }
      }
    );

    $("copyPasswordButton").addEventListener(
      "click",
      () => {
        const network = selectedNetwork();

        if (network?.password) {
          copyText(
            network.password,
            "Wi-Fi password"
          );
        } else {
          showToast(
            "There is no password saved for this network."
          );
        }
      }
    );

    $("deleteNetworkButton").addEventListener(
      "click",
      async () => {
        const network = selectedNetwork();

        if (
          !network ||
          !window.confirm(
            `Delete "${network.ssid}" from this device?`
          )
        ) {
          return;
        }

        state.networks = state.networks.filter(
          item => item.id !== network.id
        );

        await persistVault();

        $("networkDialog").close();

        state.selectedId = null;

        renderNetworks();

        showToast("Saved network deleted.");
      }
    );

    $("exportButton").addEventListener(
      "click",
      exportBackup
    );

    $("importInput").addEventListener(
      "change",
      event => importBackup(event.target.files?.[0])
    );

    document.querySelectorAll("[data-help]").forEach(
      button => {
        button.addEventListener(
          "click",
          () => showHelp(button.dataset.help)
        );
      }
    );

    $("guideAndroid").addEventListener(
      "click",
      () => showGuide("android")
    );

    $("guideChromebook").addEventListener(
      "click",
      () => showGuide("chromebook")
    );

    window.addEventListener(
      "online",
      updateConnectionStatus
    );

    window.addEventListener(
      "offline",
      updateConnectionStatus
    );

    window.addEventListener(
      "beforeinstallprompt",
      event => {
        event.preventDefault();

        state.installPrompt = event;

        $("installButton").classList.remove("hidden");
      }
    );

    $("installButton").addEventListener(
      "click",
      async () => {
        if (!state.installPrompt) return;

        state.installPrompt.prompt();

        await state.installPrompt.userChoice;

        state.installPrompt = null;

        $("installButton").classList.add("hidden");
      }
    );
  }

  async function registerServiceWorker() {
    if (
      !("serviceWorker" in navigator) ||
      location.protocol === "file:"
    ) {
      return;
    }

    try {
      await navigator.serviceWorker.register(
        "./service-worker.js"
      );
    } catch (error) {
      console.warn(
        "Offline cache could not be registered:",
        error
      );
    }
  }

  async function init() {
    updateConnectionStatus();

    bindEvents();

    setVaultView(
      hasVault() ? "unlock" : "setup"
    );

    renderNetworks();

    await registerServiceWorker();

    if (
      !window.isSecureContext ||
      !crypto?.subtle
    ) {
      showToast(
        "Use HTTPS to activate encrypted storage."
      );
    }
  }

  document.addEventListener(
    "DOMContentLoaded",
    init
  );

})();
