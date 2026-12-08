
// 2222222222222222222222222222222



/********************************************
 * script.js — FULL FILE with Firestore sync
 * (Numbered code edits in comments)
 ********************************************/

/* =========================================
   [1] Firebase SDK imports + init (top-level)
   ========================================= */
// Firebase v9+ CDN imports
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.2.1/firebase-app.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  enableIndexedDbPersistence,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/12.2.1/firebase-firestore.js";

// Firebase config
const firebaseConfig = {
  apiKey: "AIzaSyD90ou_VU3c2QWu8O9tEKO41ccWwrTdlw0",
  authDomain: "collection-b09db.firebaseapp.com",
  projectId: "collection-b09db",
  storageBucket: "collection-b09db.firebasestorage.app",
  messagingSenderId: "952428700049",
  appId: "1:952428700049:web:95e2a1504cf42700d9fa30",
};

// Initialize Firebase app
const fbApp = initializeApp(firebaseConfig);

// Initialize Firestore and enable offline persistence
const db = getFirestore(fbApp);
enableIndexedDbPersistence(db).catch((err) => {
  // Ignore persistence errors (multi-tab, etc.)
  console.warn("IndexedDB persistence could not be enabled:", err.message);
});


/* ===========================================================
   [2] Sync constants, device ID, and meta helpers (top-level)
   =========================================================== */
const FIRESTORE_COLLECTION = "appState";
const FIRESTORE_DOC_ID = "shared";
const FS_DOC_REF = () => doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC_ID);

function getDeviceId() {
  let id = localStorage.getItem("deviceId");
  if (!id) {
    id = "dev_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem("deviceId", id);
  }
  return id;
}
const DEVICE_ID = getDeviceId();

function getLocalMeta() {
  try {
    return JSON.parse(localStorage.getItem("appMeta")) || {};
  } catch {
    return {};
  }
}
function setLocalMeta(meta) {
  localStorage.setItem("appMeta", JSON.stringify(meta || {}));
}

/* ===================================================================
   [3] Merge strategy (most-recently-closed snapshot wins on conflicts)
   =================================================================== */
function deepMergeAppData(preferred, fallback) {
  // Start with a shallow copy of the preferred snapshot
  const result = { ...preferred };

  // Merge simple top-level keys if missing in preferred
  const topKeys = [
    "notes",
    "navigation",
    "background",
    "font",
    "fontSize",
    "contentWidth",
    "theme",
    "layout",
  ];
  topKeys.forEach((k) => {
    if (result[k] == null && fallback[k] != null) result[k] = fallback[k];
  });

  // Merge notes object: key-by-key choose preferred when both present
  const prefNotes = preferred.notes || {};
  const fallNotes = fallback.notes || {};
  const mergedNotes = { ...fallNotes, ...prefNotes };
  result.notes = mergedNotes;

  return result;
}

/* ===========================================================
   [4] Firestore save/load helpers + debounced save (top-level)
   =========================================================== */
let saveTimer = null;
function saveToFirestoreDebounced(payload, delay = 500) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      await setDoc(
        FS_DOC_REF(),
        {
          data: payload.appData,
          lastSavedAt: Date.now(),
          // lastClosedAt is only set during "close" events
          lastDeviceId: DEVICE_ID,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch {
      // Offline or other issue; Firestore will retry when possible.
    }
  }, delay);
}

async function saveCloseSnapshotToFirestore(appData, lastClosedAtMillis) {
  try {
    await setDoc(
      FS_DOC_REF(),
      {
        data: appData,
        lastClosedAt: lastClosedAtMillis,
        lastDeviceId: DEVICE_ID,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch {
    // Offline; will sync later if persistence is available.
  }
}

async function fetchFirestoreSnapshot() {
  try {
    const snap = await getDoc(FS_DOC_REF());
    if (snap.exists()) {
      const d = snap.data();
      return {
        appData: d.data,
        lastClosedAt: d.lastClosedAt || 0,
        lastSavedAt: d.lastSavedAt || 0,
        lastDeviceId: d.lastDeviceId || null,
      };
    }
  } catch {
    // ignore; likely offline
  }
  return null;
}

/* =========================================
   [5] Live listener (optional) for remote wins
   ========================================= */
function startFirestoreListener(getAppData, setAppDataAndApply) {
  // If another device closes more recently, adopt its snapshot.
  onSnapshot(FS_DOC_REF(), (snap) => {
    if (!snap.exists()) return;
    const d = snap.data() || {};
    const remote = {
      appData: d.data || null,
      lastClosedAt: d.lastClosedAt || 0,
      lastSavedAt: d.lastSavedAt || 0,
    };
    if (!remote.appData) return;

    const meta = getLocalMeta();
    const localLastClosed = meta.lastClosedAt || 0;

    if (remote.lastClosedAt && remote.lastClosedAt > localLastClosed) {
      // Remote was closed more recently -> adopt
      const merged = deepMergeAppData(remote.appData, getAppData());
      setAppDataAndApply(merged, {
        lastClosedAt: remote.lastClosedAt,
        lastSavedAt: Date.now(),
      });
    }
  });
}

/* =========================
   [6] Main app (original)
   ========================= */













   $(document).ready(function () {
    $("link[rel='stylesheet']").slice(1).remove();
    $(".container").slice(1).remove();

     // ================================
     // APP DATA (single object) + helpers
     // ================================
     const defaultAppData = () => ({
       // notes store both item-level notes and per-word notes:
       //   - `${divId}::note` => string
       //   - `${divId}::${word}` => string
       notes: {},
    // navigation state for the nested book/chapter/group/item UI
    navigation: {
      elements: {},
      activeItem: null,
    },
       theme: "gradient", // "gradient" | "white"
       layout: "horizontal", // "horizontal" | "vertical"
     });

     let appData;
    let scrollToLoadedItem = false;

     /* ---------------------------------------------------------
     [7] loadAppData/saveAppData EXTENDED for Firestore writes
     --------------------------------------------------------- */
     function loadAppData() {
       try {
         appData =
           JSON.parse(localStorage.getItem("appData")) || defaultAppData();
       } catch (e) {
         appData = defaultAppData();
       }
       return appData;
     }
     function ensureNavigationState() {
       if (!appData.navigation || typeof appData.navigation !== "object") {
         appData.navigation = { elements: {}, activeItem: null };
       }
       if (!appData.navigation.elements) {
         appData.navigation.elements = {};
       }
       if (appData.navigation.activeItem == null) {
         appData.navigation.activeItem = null;
       }
     }

     function saveAppData() {
       ensureNavigationState();
       localStorage.setItem("appData", JSON.stringify(appData));

       // [7a] Firestore write (debounced)
       saveToFirestoreDebounced({ appData });
     }

     function getNavigationElementKey(el) {
       const $el = $(el);
       const tag = $el.prop("tagName").toLowerCase();
       const group = $el.data("group") || "";
       const text = ($el.text() || "").trim();

       if ($el.hasClass("item")) {
         return `item:${group}:${$el.data("file") || ""}:${$el.data("id") || ""}:${text}`;
       }
       if ($el.hasClass("sub-header")) {
         return `subheader:${group}:${text}`;
       }
       if ($el.hasClass("header")) {
         return `header:${group}:${text}`;
       }
       return `${tag}:${group}:${text}`;
     }

     function getAutoloadItemForCategory($categoryEl) {
       if (!$categoryEl || !$categoryEl.length) return $();

       const nextItems = $categoryEl
         .nextUntil(".header, .sub-header", ".item[data-autoload='true']")
         .filter(function () {
           return $(this).attr("data-autoload") === "true";
         });

       return nextItems.first();
     }

     function loadDefaultItemForCategory($categoryEl) {
       const $defaultItem = getAutoloadItemForCategory($categoryEl);
       if (!$defaultItem.length) return false;

       $(".item").addClass("hidden");
       $defaultItem.addClass("hidden");
       $defaultItem.trigger("click");
       return true;
     }

     function clearLoadedContent() {
       $(".content").empty();
       $(".item").removeClass("active");
     }

     function saveNavigationState() {
       ensureNavigationState();

       const elements = {};
       $(".header, .sub-header, .item").each(function () {
         elements[getNavigationElementKey(this)] = $(this).hasClass("hidden");
       });

       const activeItem = $(".item.active").not("[data-autoload='true']").first();
       const activeGroup = activeItem.data("group") || null;
       const activeSubheader = activeItem.length
         ? activeItem.prevAll(`.sub-header[data-group='${activeGroup}']`).first()
         : $();
       appData.navigation.elements = elements;
       appData.navigation.activeItem = activeItem.length
         ? {
             key: getNavigationElementKey(activeItem[0]),
             file: activeItem.data("file") || null,
             id: activeItem.data("id") || null,
             group: activeGroup,
             subheader: activeSubheader.length
               ? activeSubheader.text().trim()
               : null,
             text: activeItem.text().trim(),
           }
         : null;

       saveAppData();
     }

     function restoreNavigationState() {
       ensureNavigationState();
       const saved = appData.navigation || {};
       const elements = saved.elements || {};

       $(".header, .sub-header, .item").each(function () {
         const key = getNavigationElementKey(this);
         if (Object.prototype.hasOwnProperty.call(elements, key)) {
           if (elements[key]) $(this).addClass("hidden");
           else $(this).removeClass("hidden");
         }
       });

       const activeItem = saved.activeItem;
       if (activeItem && activeItem.file && activeItem.id && activeItem.text) {
         const matchedItem = $(`.item[data-file="${activeItem.file}"][data-id="${activeItem.id}"]`)
           .filter(function () {
             if (activeItem.group && $(this).data("group") !== activeItem.group) {
               return false;
             }

             const itemSubheader = $(this)
               .prevAll(`.sub-header[data-group='${activeItem.group}']`)
               .first();
             if (activeItem.subheader) {
               return itemSubheader.text().trim() === activeItem.subheader;
             }

             if (!itemSubheader.length) return true;
             const subheaderKey = getNavigationElementKey(itemSubheader[0]);
             return !Object.prototype.hasOwnProperty.call(elements, subheaderKey) ||
               elements[subheaderKey] === false;
           })
           .first();
         if (matchedItem.length && matchedItem.attr("data-autoload") !== "true") {
           const activeGroup = activeItem.group || matchedItem.data("group");
           const activeSubheader = matchedItem.prevAll(
             `.sub-header[data-group='${activeGroup}']`
           ).first();
           if (activeSubheader.length) {
             const bookHeader = activeSubheader.hasClass("book-section")
               ? activeSubheader
                   .prevAll(`.sub-header[data-group='${activeGroup}']:not(.book-section)`)
                   .filter(function () {
                     return $(this).text().trim() === "Book";
                   })
                   .first()
               : $();

             $(".sub-header, .item").addClass("hidden");
             bookHeader.removeClass("hidden");
             activeSubheader.removeClass("hidden");
             activeSubheader
               .nextUntil(".sub-header, .header", ".item")
               .removeClass("hidden");
           }
           $(".item").removeClass("active");
           matchedItem.addClass("active");
           matchedItem.trigger("click");
         }
       }
     }

     // Optional one-time migration of any legacy keys (background/font/etc + :: note keys)
     function migrateLegacyStorageIntoAppData() {
       const existing = localStorage.getItem("appData");
       if (existing) return; // already migrated/created

       const keys = [];
       for (let i = 0; i < localStorage.length; i++) {
         const k = localStorage.key(i);
         if (k !== "appData") keys.push(k);
       }

       appData = defaultAppData();

       keys.forEach((k) => {
         const v = localStorage.getItem(k);
         if (k.includes("::")) {
           // note keys
           if (v) appData.notes[k] = v;
         } else if (k === "background") {
           appData.background = v;
         } else if (k === "font") {
           appData.font = v;
         } else if (k === "fontSize") {
           appData.fontSize = v;
         } else if (k === "contentWidth") {
           appData.contentWidth = v;
         } else if (k === "theme") {
           appData.theme = v || appData.theme;
         } else if (k === "layout") {
           appData.layout = v || appData.layout;
         }
       });

       saveAppData();
     }

     loadAppData();
     migrateLegacyStorageIntoAppData(); // harmless if nothing to migrate
     loadAppData(); // reload after potential migration

     /* =======================================================
     [8] Apply UI extracted so we can re-run after FS merges
     ======================================================= */
     function applyUIFromAppData() {
       if (appData.background) updateBackground(appData.background);
       if (appData.font) $("body").css("font-family", appData.font);
       if (appData.fontSize) $(".content").css("font-size", appData.fontSize);
       if (appData.contentWidth)
         $(".content").css("max-width", appData.contentWidth);

       if (appData.theme === "white") {
         $("body").addClass("white-theme").removeClass("gradient-theme");
       } else {
         $("body").removeClass("white-theme").addClass("gradient-theme");
         if (appData.background) updateBackground(appData.background);
       }

      const layoutToggle = $("[id='layout-toggle']");
       const container = $(".container");
       if (appData.layout === "vertical") {
         container.addClass("vertical-layout");
         layoutToggle.html("↔");
       } else {
         container.removeClass("vertical-layout");
         layoutToggle.html("↕");
       }
     }

     /* =================================================================
     [9] On-load Firestore sync (most-recently-closed snapshot wins)
     ================================================================= */
     (async function initialFirestoreSync() {
       const localMeta = getLocalMeta(); // { lastClosedAt?, lastSavedAt? }
       const fsSnap = await fetchFirestoreSnapshot();

       if (fsSnap && fsSnap.appData) {
         // Choose winner by lastClosedAt
         const fsClosed = fsSnap.lastClosedAt || 0;
         const localClosed = localMeta.lastClosedAt || 0;

         if (fsClosed >= localClosed) {
           // Firestore is newer or equal -> adopt Firestore then merge missing keys from local
           const merged = deepMergeAppData(fsSnap.appData, appData);
           appData = merged;
           saveAppData(); // triggers debounced FS save (merge: ok)
           applyUIFromAppData();
           setLocalMeta({
             ...localMeta,
             lastSavedAt: Date.now(),
             lastClosedAt: fsClosed, // align with remote
           });
         } else {
           // Local was closed more recently -> push local up as the shared version
           saveToFirestoreDebounced({ appData }, 0);
         }
       } else {
         // No remote doc -> push local up
         saveToFirestoreDebounced({ appData }, 0);
       }

       // Start live listener to accept newer "closed" snapshots
       startFirestoreListener(
         () => appData,
         (next, newMeta) => {
           appData = next;
           saveAppData();
           applyUIFromAppData();
           setLocalMeta({ ...(getLocalMeta() || {}), ...(newMeta || {}) });
         }
       );
     })();

     /* ====================================================
     [10] Close/visibility handlers to stamp lastClosedAt
     ==================================================== */
     function stampAndSyncOnClose() {
       const now = Date.now();
       const meta = getLocalMeta();
       const nextMeta = { ...meta, lastClosedAt: now, lastSavedAt: now };
       setLocalMeta(nextMeta);
       saveNavigationState();
       saveCloseSnapshotToFirestore(appData, now);
     }
     window.addEventListener("beforeunload", stampAndSyncOnClose);
     document.addEventListener("visibilitychange", () => {
       if (document.visibilityState === "hidden") {
         stampAndSyncOnClose();
       }
     });

     // ================================
     // Header click logic (unchanged behavior)
     // ================================
     $(".header").click(function () {
       const group = $(this).data("group");

       // Special handling for the top-level books (Mason, Liberty, Age, Won)
       if (
         group === "group-mason" ||
         group === "group-liberty" ||
         group === "group-age" ||
         group === "group-won"
       ) {
         const isLibertyClick = group === "group-liberty";
         const isAgeClick = group === "group-age";
         const isWonClick = group === "group-won";
         const childHeadersVisible = isLibertyClick
           ? $("[data-liberty='true']").not(".hidden").length > 0
           : isAgeClick
           ? $("[data-age='true']").not(".hidden").length > 0
           : isWonClick
           ? $("[data-won='true']").not(".hidden").length > 0
           : $("[data-mason='true']").not(".hidden").length > 0;

         if (childHeadersVisible) {
           if (isLibertyClick) {
             $("[data-liberty='true']").addClass("hidden");
           } else if (isAgeClick) {
             $("[data-age='true']").addClass("hidden");
           } else if (isWonClick) {
             $("[data-won='true']").addClass("hidden");
           } else {
             $("[data-mason='true']").addClass("hidden");
           }
           $(".header")
             .not("[data-mason='true']")
             .not("[data-liberty='true']")
             .not("[data-age='true']")
             .not("[data-won='true']")
             .removeClass("hidden");
         } else {
           $(".header")
             .not(this)
             .addClass("hidden");
           if (isLibertyClick) $("[data-liberty='true']").removeClass("hidden");
           else if (isAgeClick) $("[data-age='true']").removeClass("hidden");
           else if (isWonClick) $("[data-won='true']").removeClass("hidden");
           else $("[data-mason='true']").removeClass("hidden");
         }

         // Always hide all subheaders, items, and subheader note boxes
         $(
           ".sub-header, .item, #subheaderNoteBox, .subheaderToggleBtn"
         ).addClass("hidden");
         clearLoadedContent();
         if (!childHeadersVisible) {
           loadDefaultItemForCategory($(this));
         }
         saveNavigationState();
         return;
       }

       // Modified behavior for other headers
       const isExpanded =
         $(this).siblings(`.sub-header[data-group='${group}']`).not(".hidden")
           .length > 0;

       $(".sub-header, .item, #subheaderNoteBox, .subheaderToggleBtn").addClass(
         "hidden"
       );
       clearLoadedContent(); // clear content

       if (isExpanded) {
         // Show regular headers and handle special sections
         if ($("[data-mason='true']").not(".hidden").length > 0) {
           $("[data-mason='true']").removeClass("hidden");
           $("[data-group='group-mason']").removeClass("hidden");
         } else if ($("[data-liberty='true']").not(".hidden").length > 0) {
           $("[data-liberty='true']").removeClass("hidden");
           $("[data-group='group-liberty']").removeClass("hidden");
         } else if ($("[data-age='true']").not(".hidden").length > 0) {
           $("[data-age='true']").removeClass("hidden");
           $("[data-group='group-age']").removeClass("hidden");
         } else if ($("[data-won='true']").not(".hidden").length > 0) {
           $("[data-won='true']").removeClass("hidden");
           $("[data-group='group-won']").removeClass("hidden");
         } else {
           $(".header")
             .not("[data-mason='true']")
             .not("[data-liberty='true']")
             .not("[data-age='true']")
             .not("[data-won='true']")
             .removeClass("hidden");
         }
       } else {
         $(".header").not(this).addClass("hidden");
         $(this)
           .siblings(`.sub-header[data-group='${group}']:not(.book-section)`)
           .removeClass("hidden");
       }

       // Ensure all items are hidden
       $(".item").addClass("hidden");
       if (!isExpanded) {
         loadDefaultItemForCategory($(this));
       }
       saveNavigationState();
     });

     // ================================
     // SUBHEADER CLICK FUNCTION
     // ================================
     $(".sub-header").click(function () {
       const group = $(this).data("group");
       const isBookGroup = $(this).text().trim() === "Book";
       const bookSections = $(this).nextUntil(".header", ".book-section");
       const isExpanded =
         isBookGroup
           ? bookSections.not(".hidden").length > 0
           : $(this).nextUntil(".sub-header", ".item").not(".hidden").length > 0;

       // Always hide other subheader note boxes and toggle buttons
       $("#subheaderNoteBox, .subheaderToggleBtn").remove();

       const screenIsLarge = window.innerWidth >= 1000;

       if (!isExpanded) {
         // Hide all items and other subheaders
         $(".item, .sub-header").addClass("hidden");
         $(this).removeClass("hidden");

         // Book reveals section titles; ordinary subheaders reveal their items.
         const items = isBookGroup
           ? bookSections
           : $(this).nextUntil(".sub-header", ".item").not("[data-autoload='true']");
         const defaultItem = isBookGroup
           ? $()
           : $(this).nextUntil(".sub-header", ".item[data-autoload='true']").first();

         if (defaultItem.length) {
           $(this).nextUntil(".sub-header", ".item[data-autoload='true']").addClass("hidden");
           items.removeClass("hidden");
         } else {
           items.removeClass("hidden");
         }

         // Hide all other note boxes
         clearLoadedContent();

         // -----------------------------
         // Add subheader note box (all screen sizes)
         // -----------------------------
         const subheaderId = $(this).data("id") || $(this).text().trim();
         const noteKey = `${subheaderId}::note`;

         // Only load saved note for large screens
         const savedNote = screenIsLarge ? appData.notes[noteKey] || "" : "";

         const noteBox = $(`
  <textarea id="subheaderNoteBox" placeholder="Type your subheader note..."
    style="
      display:block;
      width: calc(100% - 40px);
      margin: 0.5em auto;
      font-size: 0.9em;
      color: #ffffe0;
      background: transparent;
      border: 1px solid rgba(255,255,224,0.3);
      padding: 4px;
      resize: vertical;
    "
  >${savedNote}</textarea>
`);

         // Default collapsed state
         noteBox.css({ height: "2em", overflow: "hidden" });

         // Toggle expand/collapse button (unchanged)
         const toggleBtn = $(
           '<button class="subheaderToggleBtn">+</button>'
         ).css({
           display: "block",
           margin: "0.3em auto",
           padding: "0",
           width: "1.5em",
           height: "1.5em",
           "line-height": "1.5em",
           "text-align": "center",
           "font-size": "1em",
           "border-radius": "50%",
           border: "1px solid rgba(255,255,224,0.5)",
           background: "transparent",
           color: "#ffffe0",
           cursor: "pointer",
         });

         toggleBtn.on("click", function (e) {
           e.stopPropagation();
           if (noteBox.hasClass("expanded")) {
             noteBox
               .removeClass("expanded")
               .css({ height: "2em", overflow: "hidden" });
           } else {
             noteBox
               .addClass("expanded")
               .css({
                 height: noteBox[0].scrollHeight + "px",
                 overflow: "visible",
               });
           }
         });

         // Insert into DOM
         if (items.length > 0) items.last().after(noteBox);
         else $(this).after(noteBox);
         noteBox.before(toggleBtn);

         // Auto-grow and save only for large screens
        //  111111111111111111111111111111111111111111111
        //  noteBox.on("input", function () {
        //    if (noteBox.hasClass("expanded")) {
        //      this.style.height = "auto";
        //      this.style.height = this.scrollHeight + "px";
        //    }

        //    if (screenIsLarge) {
        //      const val = $(this).val().trim();
        //      if (val) appData.notes[noteKey] = val;
        //      else delete appData.notes[noteKey];
        //      saveAppData();
        //    }
        //  });

        let lastValue = noteBox.val();
        noteBox.on("input", function () {
          if (noteBox.hasClass("expanded")) {
            this.style.height = "auto";
            this.style.height = this.scrollHeight + "px";
          }

          if (screenIsLarge) {
            const val = $(this).val().trim();
            if (val !== lastValue) {
              lastValue = val;
              if (val) appData.notes[noteKey] = val;
              else delete appData.notes[noteKey];
              saveAppData();
            }
          }
        });


         // Ensure other items remain hidden
         $(".item").not(items).addClass("hidden");
         if (defaultItem.length) {
           defaultItem.trigger("click");
         }
       } else {
         // Collapse: show only sibling subheaders of this group
         $(`[data-group='${group}'].sub-header:not(.book-section)`).removeClass("hidden");
         $(".item").addClass("hidden");
         $("#subheaderNoteBox, .subheaderToggleBtn").remove();
         clearLoadedContent();
       }

       saveNavigationState();
     });

     // ================================
     // ITEM CLICK FUNCTION
     // ================================
     $(".item").click(function () {
       // Mark active
       $(".item").removeClass("active");
       $(this).addClass("active");

       const file = $(this).data("file");
       const divId = $(this).data("id");
      const currentItem = this;
       const selector = "#" + divId;

       // Load item content
       $(".content").load(file + " " + selector, function (responseText, textStatus) {
         const loadedSection = $(".content").find(selector);
         if (textStatus === "error" || !loadedSection.length) {
           $(".content").html(
             '<div style="padding:0.75em 0;color:#ffffe0;">Item text could not load. Reconnect once, reload the app, then go offline again.</div>'
           );
           return;
         }

         // Remove previous item-level note UI
         $("#itemNoteBox, #selectAllBtn, #itemFloatBtn").remove();

         // Create select all button
         const selectAllBtn = $(`
      <button id="selectAllBtn"
        style="
          display: block;
          margin-bottom: 0.5em;
          padding: 6px 12px;
          font-size: 0.85em;
          color: #ffffe0;
          background: rgba(255,255,224,0.1);
          border: 1px solid rgba(255,255,224,0.3);
          border-radius: 4px;
          cursor: pointer;
          transition: background 0.2s ease;
        ">-</button>
    `);

         // Create item note box
         const noteKey = `${divId}::note`;
         const savedNote = appData.notes[noteKey] || "";
         const noteBox = $(`
      <textarea id="itemNoteBox"
        placeholder="Type your note..."
        style="
          display: block;
          width: calc(100% - 40px);
          margin-bottom: 1em;
          font-size: 0.9em;
          color: #ffffe0;
          background: transparent;
          border: 1px solid rgba(255,255,224,0.3);
          padding: 4px;
          resize: vertical;
        ">${savedNote}</textarea>
    `);
         $(".content").prepend(noteBox);
         $(".content").prepend(selectAllBtn);

         // Add hover effect for button
         selectAllBtn.hover(
           function() { $(this).css("background", "rgba(255,255,224,0.2)"); },
           function() { $(this).css("background", "rgba(255,255,224,0.1)"); }
         );

         // Add click handler for select all button
         selectAllBtn.on("click", function (e) {
           e.stopPropagation();
           e.preventDefault();
           
           const selection = window.getSelection();
           const range = document.createRange();
           
           // Get all text content except the note box and button
           const contentDiv = document.querySelector(".content");
           const loadedContentDiv = contentDiv.querySelector("#" + divId);
           
           if (loadedContentDiv) {
             range.selectNodeContents(loadedContentDiv);
             selection.removeAllRanges();
             selection.addRange(range);
           }
         });

         // Auto-grow + save note
        //  222222222222222222222222222222222222222222222222222222222
        //  noteBox
        //    .on("input", function () {
        //      this.style.height = "auto";
        //      this.style.height = this.scrollHeight + "px";
        //      const val = $(this).val().trim();
        //      if (val) appData.notes[noteKey] = val;
        //      else delete appData.notes[noteKey];
        //      saveAppData();
        //    })
        //    .trigger("input");

        let lastValue = noteBox.val();
        noteBox.on("input", function () {
          this.style.height = "auto";
          this.style.height = this.scrollHeight + "px";

          const val = $(this).val().trim();
          if (val !== lastValue) {
            lastValue = val;
            if (val) appData.notes[noteKey] = val;
            else delete appData.notes[noteKey];
            saveAppData();
          }
        });


         // Wrap text nodes in spans (skip note box and select button)
         $(".content")
           .find("*")
           .not("#itemNoteBox, #selectAllBtn")
           .contents()
           .each(function () {
             if (this.nodeType === 3 && this.textContent.trim().length > 0) {
               let cleaned = this.textContent.replace(/\n/g, "");
               const parts = cleaned.split(/(\s+)/);
               const wrapped = parts
                 .map((part) => {
                   if (/^\s+$/.test(part)) return part;
                   return `<span class="noteWord">${part}</span>`;
                 })
                 .join("");
               $(this).replaceWith(wrapped);
             }
           });

         // Remove empty noteWord spans
         $(".content")
           .find(".noteWord")
           .filter(function () {
             return $(this).text().trim() === "";
           })
           .remove();

         // Highlight words with saved notes
         $(".noteWord").each(function () {
           const key = `${divId}::${$(this).text()}`;
           if (appData.notes[key]) $(this).addClass("has-note");
         });

         // Add click handler for words
         $(".noteWord")
           .off("click")
           .on("click", function () {
             const key = `${divId}::${$(this).text()}`;
             $("#noteInput").val(appData.notes[key] || "");
             $("#noteOverlay").removeClass("hidden").data("note-key", key);
             $("#overlayBackdrop").addClass("visible");
           });

         // Optional: scrollTop & spacing
         $(".content").append('<button id="scrollTopBtn"></button>');
         const nextItem = $(currentItem)
           .nextUntil(".sub-header, .header", ".item")
           .first();
         $(".content").append(
           $('<button id="nextItemBtn" type="button" aria-label="Open next item" title="Open next item">&gt;</button>')
             .prop("disabled", !nextItem.length)
         );
         $(".content").append('<div style="height: 30em;"></div>');
         if (scrollToLoadedItem) {
           scrollToLoadedItem = false;
           loadedSection[0].scrollIntoView({ behavior: "smooth", block: "start" });
         }
         saveNavigationState();
       });
     });

     // ================================
     // Item picker
     // ================================
     const pickedItems = [];
     let pickingEnabled = false;
     const pickerPanel = $("#picker-panel");
     const pickerList = $("#picker-list");
     const pickerStatus = $("#picker-status");

     $("#picker-toggle").on("click", function () {
       pickingEnabled = !pickingEnabled;
       $(this)
         .toggleClass("active", pickingEnabled)
         .attr("aria-pressed", String(pickingEnabled));
       pickerPanel.prop("hidden", !pickingEnabled);
       pickerStatus.text(
         pickingEnabled ? "Right-click items to add them." : ""
       );
     });

     $(document).on("contextmenu", ".item", function (event) {
       if (!pickingEnabled) return;

       event.preventDefault();
       const item = {
         file: $(this).data("file"),
         id: $(this).data("id"),
         title: $(this).text().trim(),
       };

       if (!item.file || !item.id || !item.title) {
         pickerStatus.text("This item does not have text available to load.");
         return;
       }

       pickedItems.push(item);
       $("<li>").text(item.title).appendTo(pickerList);
       pickerStatus.text(`${pickedItems.length} item(s) selected.`);
     });

     $("#picker-load").on("click", async function () {
       if (!pickedItems.length) {
         pickerStatus.text("Right-click items to add them first.");
         return;
       }

       pickerStatus.text("Loading picked items...");
       try {
         const documentsByFile = new Map();
         await Promise.all(
           [...new Set(pickedItems.map((item) => item.file))].map(async (file) => {
             const response = await $.ajax({ url: file, dataType: "html" });
             documentsByFile.set(
               file,
               new DOMParser().parseFromString(response, "text/html")
             );
           })
         );

         const entries = pickedItems.map((item) => {
           const source = documentsByFile.get(item.file).getElementById(item.id);
           if (!source) {
             throw new Error(`Could not find section "${item.id}" in ${item.file}.`);
           }

           const title = $("<div>", {
             class: "picker-entry-title",
             text: item.title,
           });
           const text = $(source.cloneNode(true)).removeAttr("id");
           const entry = $("<section>", { class: "picker-entry" })
             .append(title)
             .append(text);
           return entry;
         });

         const content = $(".content").first().empty();
         entries.forEach((entry, index) => {
           content.append(entry);
           if (index < entries.length - 1) {
             content.append('<div class="picker-entry-separator" aria-hidden="true"></div>');
           }
         });
         pickerStatus.text(`${entries.length} item(s) loaded.`);
       } catch (error) {
         console.error("Could not load picked items:", error);
         pickerStatus.text("Some picked text could not be loaded. Please try again.");
       }
     });

     // ================================
     // Content-item switcher (unchanged)
     // ================================
     $(document).on("click", ".content-item", function () {
       const targetId = $(this).data("content");
       const container = $(this).closest(".content-container");
       container.find(".content-text").addClass("hidden");
       container.find("#" + targetId).removeClass("hidden");
     });

     // ================================
     // Overlay save/close -> appData.notes
     // ================================
     $("#overlayBackdrop").click(function () {
       const key = $("#noteOverlay").data("note-key");
       const value = $("#noteInput").val().trim();

       if (value) {
         appData.notes[key] = value;
       } else {
         delete appData.notes[key];
       }
       saveAppData();

       // Update highlight
       const [sectionId, word] = key.split("::");
       $(".noteWord").each(function () {
         if ($(this).text() === word) {
           if (value) $(this).addClass("has-note");
           else $(this).removeClass("has-note");
         }
       });

       $("#noteOverlay").addClass("hidden");
       $("#overlayBackdrop").removeClass("visible");
     });

    //  11111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111
     // Auto-grow textarea height
     $("#noteInput").on("input", function () {
       this.style.height = "auto";
       this.style.height = this.scrollHeight + "px";
     });

     $("#closeNoteBtn").click(function () {
       const key = $("#noteOverlay").data("note-key");
       const value = $("#noteInput").val().trim();

       if (value) {
         appData.notes[key] = value;

         // Highlight the word after saving
         const [sectionId, word] = key.split("::");
         $(".content")
           .find(".noteWord")
           .each(function () {
             if ($(this).text() === word) {
               $(this).addClass("has-note");
             }
           });
       } else {
         delete appData.notes[key];
       }

       saveAppData();
       $("#noteOverlay").addClass("hidden");
       $("#overlayBackdrop").removeClass("visible");
     });

     $("#noteBox").click(function (event) {
       event.stopPropagation(); // Stop click from bubbling to #overlayBackdrop
     });

     // ================================
     // Background/theme/font/size/width using appData
     // ================================
     function updateBackground(backgroundValue) {
       const styleSheet = document.styleSheets[0];
       const rules = styleSheet && (styleSheet.cssRules || styleSheet.rules);
       if (!rules) return;

       for (let i = 0; i < rules.length; i++) {
         if (rules[i].selectorText === "body::before") {
           rules[i].style.background = backgroundValue;
           appData.background = backgroundValue;
           saveAppData();
           break;
         }
       }
     }

     // Apply saved UI
     applyUIFromAppData();
     restoreNavigationState();

     // Toggle rows (unchanged)
     $(".control-toggle").click(function () {
       const type = $(this).data("type");
      const targetRow = $(`[id='${type}-row']`);

       if (targetRow.css("display") === "flex") {
         targetRow.hide();
         return;
       }
       $(".option-row").hide();
       targetRow.css("display", "flex");
     });

     // Color buttons -> gradient theme
     $("[id='colors-row'] button")
       .not("[id='whiteThemeBtn']")
       .click(function () {
         const gradient = $(this).data("gradient");
         $("html, body").removeClass("white-theme").addClass("gradient-theme");
         updateBackground(gradient);
         appData.theme = "gradient";
         saveAppData();
       });

     // White theme
    $("[id='whiteThemeBtn']").click(function () {
       $("html, body").removeClass("gradient-theme").addClass("white-theme");
       appData.theme = "white";
       saveAppData();
     });

     // Font buttons
     $("#fonts-row button").click(function () {
       const fontFamily = $(this).data("font");
       $("body").css("font-family", fontFamily);
       appData.font = fontFamily;
       saveAppData();
     });

     // Size buttons
     $("#sizes-row button").click(function () {
       const fontSize = $(this).data("size");
       $(".content").css("font-size", fontSize);
       appData.fontSize = fontSize;
       saveAppData();
     });

     // Width buttons
     $("#width-row button").click(function () {
       const width = $(this).data("width");
       $(".content").css("max-width", width);
       appData.contentWidth = width;
       saveAppData();
     });

     // ================================
     // Layout toggle using appData.layout
     // ================================
    const layoutToggle = $("[id='layout-toggle']");
     const container = $(".container");

     if (appData.layout === "vertical") {
       container.addClass("vertical-layout");
       layoutToggle.html("↔");
     }

     layoutToggle.click(function () {
       container.toggleClass("vertical-layout");
       // Reset all hidden states when toggling layout
       $(".sub-header, .item").addClass("hidden");
       $(".header").removeClass("hidden");

       if (container.hasClass("vertical-layout")) {
         appData.layout = "vertical";
         $(this).html("↔");
       } else {
         appData.layout = "horizontal";
         $(this).html("↕");
       }
       saveAppData();
       applyUIFromAppData();
     });

     // ================================
     // Service worker (kept as in your script)
     // ================================
     if ("serviceWorker" in navigator) {
       if (
         window.location.hostname !== "127.0.0.1" &&
         window.location.hostname !== "localhost"
       ) {
          navigator.serviceWorker.register("service-worker.js").then((registration) => {
            // Ask the browser to check for a new SW now instead of waiting.
            registration.update();
          });
       } else {
         navigator.serviceWorker.getRegistrations().then((registrations) => {
           for (let registration of registrations) {
             registration.unregister();
           }
         });
       }
     }

     // ================================
     // Connectivity banner (cloud sync notice)
     // ================================
     // Offline banner removed so it no longer overlays the interface.

     // Misc handlers (kept)
     $("#toggle-classification-bar").click(function () {
       $("#classification-bar").toggle();
     });

     $(document).on("click", "#scrollTopBtn", function () {
       window.scrollTo({ top: 0, behavior: "smooth" });
     });

     $(document).on("click", "#nextItemBtn", function () {
       if ($(this).prop("disabled")) return;

       const nextItem = $(".item.active")
         .nextUntil(".sub-header, .header", ".item")
         .first();
       if (nextItem.length) {
         scrollToLoadedItem = true;
         nextItem.trigger("click");
       }
     });
   });
