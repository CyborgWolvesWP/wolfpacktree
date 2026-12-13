// script.js - Fixed stable version (drop-in replacement)
// Attaches after DOMContentLoaded to avoid broken buttons
document.addEventListener('DOMContentLoaded', () => {

  // --- DOM refs (safe lookups) ---
  const canvasWrap = document.getElementById('canvas-wrap');
  const canvas = document.getElementById('canvas');
  const svg = document.getElementById('lines');

  // Failsafe redraws: lines are measured from real DOM layout, so anything
  // that can change a node's on-screen position/size after it was created
  // (web fonts finishing, the layout engine catching up on a brand-new
  // element, a window resize) should trigger one more pass so a line never
  // stays stuck in a stale spot until the user happens to drag something.
  if(canvas && typeof ResizeObserver !== 'undefined'){
    const ro = new ResizeObserver(() => { if(typeof drawLines === 'function') drawLines(); });
    ro.observe(canvas);
  }
  if(document.fonts && document.fonts.ready){
    document.fonts.ready.then(() => { if(typeof drawLines === 'function') drawLines(); });
  }
  window.addEventListener('load', () => { if(typeof drawLines === 'function') drawLines(); });
  window.addEventListener('resize', () => { if(typeof drawLines === 'function') drawLines(); });
  const inspector = document.getElementById('inspector');
  const tplPerson = document.getElementById('tpl-person');

  // ============================================================
  // Custom dialog system (replaces native alert/confirm/prompt).
  // The browser's built-in dialogs block the whole tab, can't be
  // themed, and look out of place next to the rest of the app, so
  // every call site now goes through one of the three helpers below.
  // ============================================================
  const appModal = document.getElementById('app-modal');
  const appModalTitle = document.getElementById('app-modal-title');
  const appModalMessage = document.getElementById('app-modal-message');
  const appModalInput = document.getElementById('app-modal-input');
  const appModalControls = document.getElementById('app-modal-controls');
  const appModalOverlay = document.getElementById('app-modal-overlay');

  let modalActiveCleanup = null;

  function closeAppModal() {
    if(!appModal) return;
    appModal.classList.add('hidden');
    appModalControls.innerHTML = '';
    appModalInput.classList.add('hidden');
    // NOTE: deliberately NOT clearing appModalInput.value here. Every
    // button's click handler calls closeAppModal() first and THEN runs
    // its own onClick (e.g. customPrompt's OK handler reads
    // appModalInput.value to get what was typed) — clearing the value
    // here meant that read always saw '', so every customPrompt() in
    // the app (new slot name, rename, etc.) silently did nothing no
    // matter what the user typed or clicked. The value gets reset to a
    // fresh default in openAppModal() the next time a prompt is shown,
    // so there's no stale-value risk from leaving it be here.
    if(modalActiveCleanup){ modalActiveCleanup(); modalActiveCleanup = null; }
  }

  function openAppModal({ title, message, showInput, inputValue, buttons }) {
    if(!appModal){
      // Extremely defensive fallback in case the modal markup is missing;
      // should not happen in normal operation.
      return;
    }
    appModalTitle.textContent = title || '';
    appModalMessage.textContent = message || '';
    appModalControls.innerHTML = '';

    if(showInput){
      appModalInput.classList.remove('hidden');
      appModalInput.value = inputValue || '';
    } else {
      appModalInput.classList.add('hidden');
    }

    buttons.forEach(btn => {
      const b = document.createElement('button');
      b.textContent = btn.label;
      if(btn.variant) b.classList.add(btn.variant);
      b.addEventListener('click', () => {
        closeAppModal();
        if(btn.onClick) btn.onClick();
      });
      appModalControls.appendChild(b);
    });

    const escHandler = (e) => {
      if(e.key === 'Escape'){
        closeAppModal();
        const cancelBtn = buttons.find(b => b.isCancel);
        if(cancelBtn && cancelBtn.onClick) cancelBtn.onClick();
      } else if(e.key === 'Enter' && showInput){
        closeAppModal();
        const primaryBtn = buttons.find(b => b.isPrimary);
        if(primaryBtn && primaryBtn.onClick) primaryBtn.onClick();
      }
    };
    document.addEventListener('keydown', escHandler);
    modalActiveCleanup = () => document.removeEventListener('keydown', escHandler);

    appModal.classList.remove('hidden');
    if(showInput){
      appModalInput.focus();
      appModalInput.select();
    }
  }

  if(appModalOverlay){
    appModalOverlay.addEventListener('click', () => closeAppModal());
  }

  // customAlert(message, onClose?) — replaces customAlert()
  function customAlert(message, onClose) {
    openAppModal({
      title: 'Notice',
      message,
      buttons: [{ label: 'OK', variant: 'primary', isPrimary: true, isCancel: true, onClick: onClose }]
    });
  }

  // customConfirm(message, onYes, onNo?) — replaces `if(confirm(message)) ...`
  function customConfirm(message, onYes, onNo) {
    openAppModal({
      title: 'Please confirm',
      message,
      buttons: [
        { label: 'No', isCancel: true, onClick: onNo },
        { label: 'Yes', variant: 'primary', isPrimary: true, onClick: onYes }
      ]
    });
  }

  // customPrompt(message, defaultValue, onSubmit) — onSubmit receives the
  // entered string, or null if the user cancelled. Replaces prompt().
  function customPrompt(message, defaultValue, onSubmit, title = 'Enter a value') {
    openAppModal({
      title,
      message,
      showInput: true,
      inputValue: defaultValue,
      buttons: [
        { label: 'Cancel', isCancel: true, onClick: () => onSubmit && onSubmit(null) },
        { label: 'OK', variant: 'primary', isPrimary: true, onClick: () => onSubmit && onSubmit(appModalInput.value) }
      ]
    });
  }

  // customChoice(message, options[], onPick) — options: [{label, value}]
  // Replaces the old "type a number into prompt()" menu pattern used for
  // the node right-click context menu.
  function customChoice(title, options, onPick) {
    openAppModal({
      title,
      message: '',
      buttons: [
        ...options.map(opt => ({ label: opt.label, onClick: () => onPick && onPick(opt.value) })),
        { label: 'Cancel', isCancel: true, onClick: () => onPick && onPick(null) }
      ]
    });
  }

  // ------------------------------------------------------------
  // Toast notifications (brief, auto-dismissing feedback — used
  // for undo/redo and other quick confirmations that don't need
  // to block the user with a modal).
  // ------------------------------------------------------------
  const toastContainer = document.getElementById('toast-container');
  function showToast(message, icon) {
    if(!toastContainer) return;
    const el = document.createElement('div');
    el.className = 'app-toast';
    if(icon){ const i = document.createElement('span'); i.className = 'toast-icon'; i.textContent = icon; el.appendChild(i); }
    const text = document.createElement('span');
    text.textContent = message; // wolf and slot names end up here
    el.appendChild(text);
    toastContainer.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 220);
    }, 1800);
  }

  // Header / top actions
  const btnAddWolf = document.getElementById('add-wolf');
  const btnNewFile = document.getElementById('new-file');
  const btnExport = document.getElementById('export-json');
  const inputImportFile = document.getElementById('import-file');
  const btnImport = document.getElementById('import-json');
  const saveStatus = document.getElementById('save-status');
  const chkToggleGen = document.getElementById('toggle-gen-labels');
  const chkToggleSibling = document.getElementById('toggle-sibling-lines');
  const chkToggleLineage = document.getElementById('toggle-lineage-lines');
  const globalShapeSel = document.getElementById('global-shape');
  const searchBox = document.getElementById('search-box');
  const clearSearch = document.getElementById('clear-search');
  const btnExportSVG = document.getElementById('export-svg');
  const btnExportPNG = document.getElementById('export-png');
  const btnUndo = document.getElementById('undo-btn');
  const btnRedo = document.getElementById('redo-btn');
  const genSpacingSlider = document.getElementById('gen-spacing-slider');
  const genSpacingDisplay = document.getElementById('gen-spacing-display');
  const btnCreateSiblingGroup = document.getElementById('btn-create-sibling-group');
  const btnClearSiblingGroup = document.getElementById('btn-clear-sibling-group');
  const btnToggleMultiSelect = document.getElementById('btn-toggle-multiselect-mode');
  const siblingGroupsPanel = document.getElementById('sibling-groups-panel');
  const multiHint = document.getElementById('multi-hint');
  const themeSelector = document.getElementById('theme-selector');
  const nodeSizeSlider = document.getElementById('node-size-slider');
  const nodeSizeDisplay = document.getElementById('node-size-display');
  const btnResetDefaults = document.getElementById('btn-reset-defaults');
  const inpProfileLink = document.getElementById('inp-profile-link');
  const btnOpenProfile = document.getElementById('btn-open-profile');

  // Legend panel for relationship types
  const legendPanel = document.getElementById('legend-panel');
  const btnToggleLegend = document.getElementById('btn-toggle-legend');
  const btnLockLegend = document.getElementById('btn-lock-legend');
  const btnCloseLegend = document.getElementById('btn-close-legend');
  const legendDragHandle = document.getElementById('legend-drag-handle');
  const btnToggleReadonly = document.getElementById('btn-toggle-readonly');
  const btnToggleInspector = document.getElementById('btn-toggle-inspector');

  // Family tree slots management
  const btnCreateSlot = document.getElementById('btn-create-slot');
  const btnSwitchSlot = document.getElementById('btn-switch-slot');
  const btnDeleteSlot = document.getElementById('btn-delete-slot');
  const slotSelector = document.getElementById('slot-selector');
  const currentSlotDisplay = document.getElementById('current-slot-display');

  // inspector controls (IDs used in your HTML)
  const inpName = document.getElementById('inp-name');
  const inpBio  = document.getElementById('inp-bio');
  const inpImg  = document.getElementById('inp-img');
  const inpGen  = document.getElementById('inp-gen');
  const inpGenNumber = document.getElementById('inp-gen-number');
  const inpGender = document.getElementById('inp-gender');
  const inpPack = document.getElementById('inp-pack');
  const inpLitter = document.getElementById('inp-litter');
  const inpBirth = document.getElementById('inp-birth'); // legacy field (may not exist)
  const inpBirthSeason = document.getElementById('inp-birth-season'); // old dropdown (may not exist)
  const inpBirthCycle  = document.getElementById('inp-birth-cycle'); // now a date input
  const inpDeath = document.getElementById('inp-death');
  const inpColor = document.getElementById('inp-color');
  const inpBgColor = document.getElementById('inp-bg-color');
  const inpRank = document.getElementById('inp-rank');
  const inpCoat = document.getElementById('inp-coat');
  const inpSkills = document.getElementById('inp-skills');
  const inpNotes = document.getElementById('inp-notes');
  const inpRarity = document.getElementById('inp-rarity');
  const inpTalents = document.getElementById('inp-talents');
  const inpVitalFlood = document.getElementById('inp-vital-flood');
  const inpVitalEarthquake = document.getElementById('inp-vital-earthquake');
  const inpVitalHurricane = document.getElementById('inp-vital-hurricane');
  const inpVitalBlizzard = document.getElementById('inp-vital-blizzard');
  const chkPassed = document.getElementById('status-passed');
  const chkFormer = document.getElementById('status-former');
  const btnAddParent = document.getElementById('btn-add-parent');
  const btnAddPartner = document.getElementById('btn-add-partner');
  const btnUnlinkPartner = document.getElementById('btn-unlink-partner');
  const btnAddChild = document.getElementById('btn-add-child');
  const btnAddSibling = document.getElementById('btn-add-sibling');
  const btnAddUnconnectedWolf = document.getElementById('btn-add-unconnected-wolf');
  const btnAddGrandparent = document.getElementById('btn-add-grandparent');
  const btnAddCousin = document.getElementById('btn-add-cousin');
  const btnAddHalfSibling = document.getElementById('btn-add-half-sibling');
  const btnDeletePerson = document.getElementById('delete-person');
  const btnApplyImage = document.getElementById('apply-image');
  const fileImg = document.getElementById('file-img');
  const btnUploadImage = document.getElementById('btn-upload-image');
  const btnClearUpload = document.getElementById('btn-clear-upload');
  const imgUploadStatus = document.getElementById('img-upload-status');
  const btnResetColor = document.getElementById('btn-reset-color');
  const btnResetBgColor = document.getElementById('btn-reset-bg-color');

  // Inspector toggle: show/hide the inspector sidebar on all screen sizes.
  // The panel normally only appears when a node is selected (via selectNode),
  // but this button lets the user explicitly open it (e.g. to see the
  // lineage-line selector or sibling groups) or collapse it to free canvas
  // space.  We track a user-requested "pinned open" state separately from
  // the per-selection .hidden toggle so selectNode() doesn't fight us.
  let inspectorPinnedOpen = false;
  if(btnToggleInspector){
    btnToggleInspector.addEventListener('click', ()=>{
      inspectorPinnedOpen = !inspectorPinnedOpen;
      if(inspectorPinnedOpen){
        // Force visible regardless of whether a node is selected
        inspector.classList.remove('hidden');
        inspector.style.display = ''; // override any media-query display:none
        btnToggleInspector.classList.add('active');
        btnToggleInspector.setAttribute('aria-expanded', 'true');
        // If something is selected, refresh the view so fields are populated
        if(selectedId) selectNode(selectedId);
      } else {
        inspector.style.display = 'none';
        btnToggleInspector.classList.remove('active');
        btnToggleInspector.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // Patch selectNode so that if the inspector was manually hidden by the
  // toggle, it only auto-shows when the user hasn't explicitly closed it.
  const _origSelectNode = selectNode;
  function selectNodePatched(id) {
    _origSelectNode(id);
    // If the user pinned the inspector closed, honour that choice
    if(!inspectorPinnedOpen && inspector.style.display === 'none'){
      inspector.style.display = 'none';
    } else {
      inspector.style.display = '';
    }
  }
  // Redirect calls made through the module-level name
  // (all internal calls use selectNode directly, so we rebind the
  //  topbar button reference; the rest of the code already uses the
  //  closure variable which can't be reassigned, so the patch is
  //  applied where it matters — the toggle button above).

  

  // --- constants & state ---
  const MAX_SLOTS = 5;
  // Namespace storage keys per app (uses header/title to differentiate pages)
  const APP_ID = (document.querySelector('#topbar h1')?.textContent || document.title || 'wolfpacktree')
    .toString().trim().toLowerCase().replace(/\s+/g,'_').replace(/[^\w\-]/g,'');
  const STORAGE_KEY = `wolfplay_family_tree_v3_${APP_ID}`;
  const SETTINGS_KEY = `wolfplay_settings_v1_${APP_ID}`;
  const SLOTS_KEY = `wolfplay_family_tree_slots_${APP_ID}`;
  const genY = Array.from({length:25}, (_, i) => 80 + i*140); // 25 generation rows
  const MIN_SCALE = 0.2, MAX_SCALE = 2.4;
  let scale = 1, panX = 0, panY = 0;
  let showBigNames = true, showFamilyNames = true, showExtendedLines = false, showLongLines = true;
  let minimapVisible = false; // declared early: applyTransform() (called immediately below, further down) references it
  let nodeCounter = 0;
  let readOnlyMode = false; // Toggle for read-only vs edit mode
  let model = {
    nodes: {},
    links: [], // parent-child relationships: [parentId, childId]
    partners: [], // partner relationships: [partner1Id, partner2Id]
    relationships: [], // extended relationships: {type: 'cousin'|'grandparent'|'half-sibling', nodes: [id1, id2], degree?: number}
    // Parent-child pairs that are real (count for generation calc and
    // "Child of ..." labels) but whose solid connector line is suppressed
    // because the child is already shown connected to the family via a
    // sibling/half-sibling line to an existing relative instead. Stored as
    // "parentId|childId" strings. See hideParentLine()/isParentLineHidden().
    hiddenParentLines: []
  };

  // Mark a parent-child data link as "don't draw a direct line for this".
  function hideParentLine(parentId, childId) {
    const key = parentId + '|' + childId;
    if(!model.hiddenParentLines.includes(key)) model.hiddenParentLines.push(key);
  }
  function isParentLineHidden(parentId, childId) {
    return model.hiddenParentLines.includes(parentId + '|' + childId);
  }
  // Ensure older saved trees (and undo/redo snapshots taken before this
  // field existed) always have a valid array here.
  function ensureModelShape() {
    if(!Array.isArray(model.hiddenParentLines)) model.hiddenParentLines = [];
    if(!Array.isArray(model.fateLog)) model.fateLog = [];
  }
  let selectedId = null;
  // Undo/Redo history
  let undoStack = [];
  let redoStack = [];
  const MAX_HISTORY = 50;
  // The tree as it was after the last finished change. This is what Undo
  // goes back to, because saveModel() runs AFTER the tree has changed.
  let lastSnapshot = null;
  let historyTimer = null;
  let typingKey = null, typingAt = 0; // groups a burst of typing into one step
  // UI flags
  let showGenLabels = true;
  let showSiblingLines = false;
  let genSpacing = 140; // vertical spacing between generations
  let multiSelection = new Set(); // ids selected for multi-select sibling grouping
  let multiSelectMode = false; // persistent multi-select mode when true
  let currentTheme = 'light'; // light, dark, or parchment
  let nodeSize = 150; // base node size in pixels
  let compareSelection = [null, null]; // two wolves to compare

  // Generations/Lineage lines feature
  const LINEAGE_LINES = {
    'primary': { name: 'Primary Line', color: '#4aa3e0', description: 'Main bloodline (blue)' },
    'secondary': { name: 'Secondary Line', color: '#e85d9a', description: 'Branch bloodline (pink)' },
    'tertiary': { name: 'Tertiary Line', color: '#4caf50', description: 'Extended bloodline (green)' },
    'quaternary': { name: 'Quaternary Line', color: '#ff9800', description: 'Distant bloodline (orange)' },
    'quinary': { name: 'Quinary Line', color: '#e53935', description: 'Fifth bloodline (red)' },
    'senary': { name: 'Senary Line', color: '#c9a227', description: 'Sixth bloodline (gold)' }
  };
  // Order in which founding bloodlines are given a colour automatically
  const AUTO_LINEAGE_ORDER = ['primary','secondary','tertiary','quaternary','quinary','senary'];
  let showLineageLines = true; // toggle for lineage line visualization

  // Family roles with associated line colors
  const ROLES = {
    'Grandfather': { color: '#000000', lineType: 'parent-child' },
    'Grandmother': { color: '#000000', lineType: 'parent-child' },
    'Father': { color: '#000000', lineType: 'parent-child' },
    'Mother': { color: '#000000', lineType: 'parent-child' },
    'Son': { color: '#000000', lineType: 'parent-child' },
    'Daughter': { color: '#000000', lineType: 'parent-child' },
    'Brother': { color: '#2196f3', lineType: 'sibling' },
    'Sister': { color: '#2196f3', lineType: 'sibling' },
    'Uncle': { color: '#000000', lineType: 'parent-child' },
    'Aunt': { color: '#000000', lineType: 'parent-child' },
    'Cousin': { color: '#4caf50', lineType: 'cousin-1st' },
    'Nephew': { color: '#000000', lineType: 'parent-child' },
    'Niece': { color: '#000000', lineType: 'parent-child' },
    'Grandson': { color: '#000000', lineType: 'parent-child' },
    'Granddaughter': { color: '#000000', lineType: 'parent-child' },
    'Partner': { color: '#2e8bd8', lineType: 'partner' },
    'Other': { color: '#666666', lineType: 'parent-child' }
  };

  // Map generation numbers to default roles (for suggestions)
  const GEN_TO_DEFAULT_ROLE = {
    0: 'Grandfather',
    1: 'Father',
    2: 'Son',
    3: 'Grandson',
    4: 'Younger'
  };

  // Map roles to colors for line rendering
  const ROLE_LINE_COLORS = {
    'Grandfather': '#000000', // parent-child default
    'Grandmother': '#000000',
    'Father': '#000000',
    'Mother': '#000000',
    'Son': '#000000',
    'Daughter': '#000000',
    'Brother': '#2196f3', // sibling color
    'Sister': '#2196f3',
    'Uncle': '#000000',
    'Aunt': '#000000',
    'Cousin': '#4caf50', // cousin color
    'Nephew': '#000000',
    'Niece': '#000000',
    'Grandson': '#000000',
    'Granddaughter': '#000000',
    'Partner': '#2e8bd8', // partner color
    'Other': '#666666'
  };

  // Helper function to get default role for generation
  function getDefaultRoleForGen(gen) {
    return GEN_TO_DEFAULT_ROLE[gen] || 'Son';
  }

  // Recalculate all node generations based on family relationships
  function recalculateGenerations() {
    const ids = Object.keys(model.nodes);
    const links = model.links.filter(([p, c]) => model.nodes[p] && model.nodes[c]);

    // Couples are treated as one block so they share a row, unless one partner
    // descends from the other (then they can't be on the same row).
    const group = {};
    ids.forEach(id => group[id] = id);
    const find = id => group[id] === id ? id : (group[id] = find(group[id]));
    const reaches = (from, to) => {
      const seen = new Set(), stack = [from];
      while (stack.length) {
        const g = stack.pop();
        if (g === to) return true;
        if (seen.has(g)) continue;
        seen.add(g);
        links.forEach(([p, c]) => { if (find(p) === g) stack.push(find(c)); });
      }
      return false;
    };
    model.partners.forEach(([a, b]) => {
      if (!model.nodes[a] || !model.nodes[b]) return;
      const x = find(a), y = find(b);
      if (x !== y && !reaches(x, y) && !reaches(y, x)) group[x] = y;
    });

    const parentGroups = {}, childGroups = {};
    ids.forEach(id => { parentGroups[find(id)] = new Set(); childGroups[find(id)] = new Set(); });
    links.forEach(([p, c]) => {
      if (find(p) === find(c)) return;
      parentGroups[find(c)].add(find(p));
      childGroups[find(p)].add(find(c));
    });

    // One row below the lowest parent
    const depth = {}, visiting = new Set();
    const depthOf = g => {
      if (depth[g] !== undefined) return depth[g];
      if (visiting.has(g)) return 0; // circular links: don't loop forever
      visiting.add(g);
      depth[g] = Math.max(0, ...[...parentGroups[g]].map(p => depthOf(p) + 1));
      visiting.delete(g);
      return depth[g];
    };
    const groups = Object.keys(parentGroups);
    groups.forEach(depthOf);

    // Move founders down to sit just above their children (shorter lines)
    [...groups].sort((a, b) => depth[b] - depth[a]).forEach(g => {
      if (!childGroups[g].size) return;
      const lowest = Math.min(...[...childGroups[g]].map(c => depth[c])) - 1;
      if (lowest > depth[g]) depth[g] = lowest;
    });

    const top = ids.length ? Math.min(...ids.map(id => depth[find(id)])) : 0;
    ids.forEach(id => { model.nodes[id].gen = depth[find(id)] - top; });
  }

  // Helper function to get all ancestors of a node
  function getAllAncestors(nodeId, visited = new Set()) {
    if (visited.has(nodeId)) return [];
    visited.add(nodeId);

    const ancestors = [];
    const parents = getParentsFor(nodeId, false);

    parents.forEach(parentId => {
      ancestors.push(parentId);
      ancestors.push(...getAllAncestors(parentId, visited));
    });

    return [...new Set(ancestors)]; // Remove duplicates
  }

  // Validate role assignment against existing links
  function validateRoleForNode(nodeId, newRole) {
    const node = model.nodes[nodeId];
    if (!node) return false;

    // Check for self-contradictory roles
    const selfIncompatible = [
      ['Brother', 'Sister'],
      ['Father', 'Mother'],
      ['Son', 'Daughter']
    ];

    for (const [role1, role2] of selfIncompatible) {
      if ((node.role === role1 && newRole === role2) ||
          (node.role === role2 && newRole === role1)) {
        return false;
      }
    }

    // Check against existing links for relationship consistency
    const parents = getParentsFor(nodeId, false);
    const children = model.links.filter(l => l[0] === nodeId).map(l => l[1]);

    // If node has parents, check parent-child role consistency
    if (parents.length > 0) {
      if (newRole === 'Partner') {
        // Partners shouldn't have parents in the same generation
        for (const parentId of parents) {
          const parent = model.nodes[parentId];
          if (parent && parent.gen === node.gen) {
            return false; // Can't be partner of someone in same generation as your parent
          }
        }
      }
    }

    // If node has children, check parent-child consistency
    if (children.length > 0) {
      if (['Brother', 'Sister', 'Cousin'].includes(newRole)) {
        // Siblings/cousins shouldn't have children (complex family relationships)
        return false;
      }
    }

    // Check partner relationships
    const partners = model.partners.filter(p => p.includes(nodeId));
    if (partners.length > 0) {
      if (['Brother', 'Sister'].includes(newRole)) {
        // Can't be sibling and have partners (unless incest, which we prevent)
        return false;
      }

      // Check generation consistency with partners
      for (const [p1, p2] of partners) {
        const partnerId = p1 === nodeId ? p2 : p1;
        const partner = model.nodes[partnerId];
        if (partner && partner.gen !== node.gen) {
          return false; // Partners must be in same generation
        }
      }
    }

    // Check for circular parent-child relationships
    if (['Father', 'Mother', 'Son', 'Daughter'].includes(newRole)) {
      // Ensure no circular relationships
      const descendants = new Set();
      const toCheck = children.slice();

      while (toCheck.length > 0) {
        const childId = toCheck.shift();
        if (descendants.has(childId)) continue;
        descendants.add(childId);

        const childChildren = model.links.filter(l => l[0] === childId).map(l => l[1]);
        toCheck.push(...childChildren);
      }

      if (descendants.has(nodeId)) {
        return false; // Would create circular relationship
      }
    }

    return true;
  }

  // Family tree slots management
  let familyTreeSlots = {}; // {slotId: {name: string, model: object, lastModified: timestamp}}
  let currentSlotId = 'default';
  let slotCounter = 0;
  let slotSaveFailed = false; // true while the browser is refusing to save

  const GENDER_ICONS = { male: '♂', female: '♀', other: '⚥' };
  const ROLE_ICONS = { Parent: '🛡', Child: '🐾', Partner: '💞' };
  let globalShape = 'circle';

  // Relationship types and visual styles
  const RELATIONSHIP_TYPES = {
    // Every type has its own colour AND dash pattern so none can be mistaken for another.
    // (Parent-child lines are coloured by bloodline when Lineage Lines is on; black when off.)
    'parent-child': { color: '#000000', style: 'solid', width: 2 },   // black solid
    'partner': { color: '#8e24aa', style: 'dashed', width: 2 },       // purple dashed
    'sibling': { color: '#00acc1', style: 'dotted', width: 2 },       // cyan dotted
    'half-sibling': { color: '#546e7a', style: 'dashed', width: 1.5 },// slate dashed
    'cousin-1st': { color: '#795548', style: 'solid', width: 1.5 },   // brown solid
    'cousin-2nd': { color: '#3f51b5', style: 'dashed', width: 1.5 },  // indigo dashed
    'cousin-distant': { color: '#9e9e9e', style: 'dotted', width: 1.5 } // gray dotted
  };

  // ── WolfPlay Season System ──────────────────────────────────────────────────
  // Anchor : Jan 1, 2026 (real life) = Winter 1  (season index 9)
  // Rule   : 1 real day = 1 season step
  // Cycle  : 12 seasons per year  (Spring1→Winter3)
  // Age    : born = Age 1; +1 every time Spring 1 (index 0) arrives after birth
  const SEASONS = ['Spring 1','Spring 2','Spring 3','Summer 1','Summer 2','Summer 3','Fall 1','Fall 2','Fall 3','Winter 1','Winter 2','Winter 3'];
  const MS_PER_DAY       = 24 * 60 * 60 * 1000;
  const SEASON_EPOCH     = new Date(2026, 0, 1); // Jan 1 2026 local midnight
  const SEASON_EPOCH_IDX = 9;                    // Winter 1

  // Absolute season step for any date (1 day = 1 step)
  function dateToSeasonStep(date) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    // round (not floor): a DST day is 23/25h long, floor() was off by one day in summer/fall
    const daysSince = Math.round((d.getTime() - SEASON_EPOCH.getTime()) / MS_PER_DAY);
    return SEASON_EPOCH_IDX + daysSince;
  }

  // Today's season step
  function nowSeasonStep() {
    return dateToSeasonStep(new Date());
  }

  // Season name from absolute step
  function seasonStepToName(step) {
    return SEASONS[((step % 12) + 12) % 12];
  }

  // Age calculation:
  //   born = Age 1; each Spring 1 (index 0) that arrives AFTER birth = +1
  //   deathDate overrides "today" as the reference point
  function calculateAge(birthDate, deathDate, birthSeasonStep) {
    // If no stored season step, derive it from a valid YYYY-MM-DD birth date
    if (typeof birthSeasonStep !== 'number' && birthDate && /^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
      const bd = new Date(birthDate + 'T00:00:00');
      if (!isNaN(bd)) birthSeasonStep = dateToSeasonStep(bd);
    }
    if (typeof birthSeasonStep === 'number') {
      let refStep = nowSeasonStep();
      if (deathDate && /^\d{4}-\d{2}-\d{2}$/.test(deathDate)) {
        const dd = new Date(deathDate + 'T00:00:00');
        if (!isNaN(dd)) refStep = dateToSeasonStep(dd);
      }
      let springs = 0;
      for (let s = birthSeasonStep + 1; s <= refStep; s++) {
        if (((s % 12) + 12) % 12 === 0) springs++;
      }
      return springs + 1; // born = age 1
    }
    // Fallback: no season data stored
    if (!birthDate) return null;
    const birth = new Date(birthDate);
    const ref   = deathDate ? new Date(deathDate) : new Date();
    if (birth.getTime() > ref.getTime()) return null;
    let age = ref.getFullYear() - birth.getFullYear();
    const md = ref.getMonth() - birth.getMonth();
    if (md < 0 || (md === 0 && ref.getDate() < birth.getDate())) age--;
    return Math.max(1, age);
  }

  // Age to show for a node. The game's own numbers win over our estimate:
  //  - passed wolf with a captured "Death Age"  -> that exact number
  //  - living wolf with a captured "Age"        -> that age + each Spring 1 since capture
  //  - otherwise                                -> estimated from birth date
  function springsBetween(a, b) {
    let c = 0;
    for (let st = a + 1; st <= b; st++) if (((st % 12) + 12) % 12 === 0) c++;
    return c;
  }
  function getNodeAge(n) {
    if (n.deathDate || n.passed) {
      if (typeof n.deathAge === 'number') return n.deathAge;
    } else if (typeof n.gameAge === 'number' && typeof n.gameAgeStep === 'number') {
      return n.gameAge + springsBetween(n.gameAgeStep, nowSeasonStep());
    }
    return calculateAge(n.birthDate, n.deathDate, n.birthSeasonStep);
  }

  // (ClanGen moon-age removed) Use standard date-based age calculations via calculateAge() when season data not present

  // safe helper
  function byId(id) { return document.getElementById(id); }
  function uid() { nodeCounter++; return 'p' + Date.now().toString(36) + nodeCounter; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // alias for compatibility; originally used to debounce line redraws.
  // Also re-draws one extra time on the next animation frame: a line can be
  // computed from a node's layout box (offsetLeft/offsetWidth etc.) the
  // instant it's created, before the browser has actually laid it out —
  // that produced the "line is missing until I nudge a node" symptom. The
  // rAF redraw runs after layout is guaranteed to have settled.
  function scheduleDrawLines(){
    drawLines();
    requestAnimationFrame(drawLines);
  }

  // Anchor points are measured from the real rendered card/circle, not a
  // guessed "size" constant, so lines always touch the actual edge of the
  // node regardless of node-size slider, theme, or label length.
  // offsetLeft/offsetTop/offsetWidth/offsetHeight are layout-box values and
  // are NOT affected by the pan/zoom CSS transform on #canvas, so they are
  // already in the same canvas-space coordinates that node.x/node.y use.
  function getAnchor(node, pos){
    const el = node && node.id ? document.getElementById(node.id) : null;
    const wrap = el ? el.querySelector('.img-wrap') : null;

    let left, top, w, h;
    if(el && wrap){
      left = el.offsetLeft + wrap.offsetLeft;
      top  = el.offsetTop  + wrap.offsetTop;
      w = wrap.offsetWidth;
      h = wrap.offsetHeight;
    } else {
      // Fallback (element not yet in the DOM): use model coords + nodeSize
      left = node.x; top = node.y; w = nodeSize; h = nodeSize;
    }

    switch(pos){
      case 'bottom-center': return { x: left + w/2, y: top + h };
      case 'top-center':    return { x: left + w/2, y: top };
      case 'left-center':   return { x: left,       y: top + h/2 };
      case 'right-center':  return { x: left + w,   y: top + h/2 };
      case 'center':        return { x: left + w/2, y: top + h/2 };
    }
    return { x: left, y: top };
  }

  // Choose left/right vs top/bottom side-anchors between two nodes so the
  // connecting line touches the circle's edge instead of cutting through
  // its middle. Used for partner / sibling / cousin style "same generation"
  // lines where nodes sit side by side.
  function getSideAnchors(A, B){
    const cA = getAnchor(A, 'center');
    const cB = getAnchor(B, 'center');
    if(A.id === B.id) return { start: cA, end: cB };
    if(cA.x <= cB.x){
      return { start: getAnchor(A, 'right-center'), end: getAnchor(B, 'left-center') };
    }
    return { start: getAnchor(A, 'left-center'), end: getAnchor(B, 'right-center') };
  }



  // Build a short, *current* description of a node's place in the tree,
  // based on its actual links/partners/sibling group — never the static
  // "role" it was given at creation time. A node keeps being called
  // "Child" forever under the old system even once it has its own kids
  // or a sibling attached, which is what made the status line confusing.
  // A wolf's generation, counted the way WolfPlay does it: founders are 1 and a
  // pup is one more than its highest parent. A pasted page's own number wins,
  // because it also counts ancestors that aren't in this tree. (n.gen is only
  // the row the card sits on.) sure=false means it could be higher.
  function wolfGen(id, seen = new Set()){
    const n = model.nodes[id];
    if(!n) return { num: null, sure: false };
    const recorded = String(n.notes || '').match(/Generation:\s*(\d+)/i);
    if(recorded) return { num: +recorded[1], sure: true };
    if(seen.has(id)) return { num: null, sure: false };
    const next = new Set(seen).add(id);
    const parents = model.links.filter(l => l[1] === id && model.nodes[l[0]]).map(l => wolfGen(l[0], next));
    if(!parents.length) return n.placeholder ? { num: null, sure: false } : { num: 1, sure: true };
    const known = parents.filter(p => p.num !== null);
    if(!known.length) return { num: null, sure: false };
    return { num: Math.max(...known.map(p => p.num)) + 1, sure: parents.length > 1 && parents.every(p => p.sure) };
  }
  function genText(id){
    const g = wolfGen(id);
    return g.num === null ? '?' : g.num + (g.sure ? '' : '+');
  }
  function describeNodeStatus(n){
    const childCount   = model.links.filter(l => l[0] === n.id).length;
    const parentIds    = getParentsFor(n.id, false);
    const parentCount  = parentIds.length;
    const partnerCount = model.partners.filter(p => p.includes(n.id)).length;
    const siblingCount = n.siblingGroup
      ? Object.values(model.nodes).filter(m => m.siblingGroup === n.siblingGroup && m.id !== n.id && m.gen === n.gen).length
      : getSiblings(n.id).length;

    const tags = [];
    if(childCount > 0) tags.push(`Parent of ${childCount}`);
    if(siblingCount > 0) tags.push(`${siblingCount} sibling${siblingCount > 1 ? 's' : ''}`);
    if(partnerCount > 0) tags.push('Partnered');
    // "Child of ..." is built fresh from whichever parent node(s) are
    // *actually* linked right now — one parent, two, or a half-sibling's
    // single parent all render correctly, and it updates live any time a
    // parent link is added/removed, instead of a static "Child" label.
    if(parentCount > 0){
      const parentNames = parentIds
        .map(pid => (model.nodes[pid] && model.nodes[pid].name) || 'Unknown')
        .join(' & ');
      tags.push(`Child of ${parentNames}`);
    }
    if(tags.length === 0) tags.push(parentCount === 0 && partnerCount === 0 ? 'Unconnected' : (n.role || 'Member'));
    return tags.join(' • ');
  }

  // Re-render every node whose status label could reference this node's
  // name: the children it's listed as a parent of ("Child of <name>"), its
  // partners (whose own label mentions "Partnered"), and its siblings. Call
  // this any time a node's name changes so the tree updates live instead of
  // only picking up the new name on the next full page refresh.
  function renderNodesReferencing(nodeId) {
    const toRender = new Set();
    model.links.forEach(([parentId, childId]) => {
      if (parentId === nodeId) toRender.add(childId);
    });
    model.partners.forEach(([a, b]) => {
      if (a === nodeId) toRender.add(b);
      if (b === nodeId) toRender.add(a);
    });
    getSiblings(nodeId).forEach(sid => toRender.add(sid));
    toRender.forEach(id => { const node = model.nodes[id]; if (node) renderNode(node); });
  }

  // return explicit sibling IDs for a node (explicit relationships)
  function getSiblings(nodeId){
    const siblings = new Set();
    model.relationships.forEach(r => {
      if(r.type === 'sibling' && r.nodes.includes(nodeId)){
        r.nodes.forEach(id => { if(id !== nodeId) siblings.add(id); });
      }
    });
    return Array.from(siblings);
  }

  // legacy stub – lines are now drawn using explicit coordinates in drawLines().
  // this definition remains for backward compatibility but should never be
  // called by newer code.
  function createRelationshipLine() {
    console.warn('deprecated createRelationshipLine called');
    return document.createElementNS('http://www.w3.org/2000/svg','line');
  }

  // Relationship detection and creation helpers
  function detectRelationships() {
    // Preserve explicit sibling relationships that were manually added
    const explicitSiblings = model.relationships.filter(r => r.type === 'sibling');

    model.relationships = [];
    const nodes = Object.values(model.nodes);

    // Re-add explicit sibling relationships
    explicitSiblings.forEach(rel => {
      model.relationships.push(rel);
    });

    // Detect siblings (share both parents) - but skip if already explicitly defined
    for(let i = 0; i < nodes.length; i++){
      for(let j = i + 1; j < nodes.length; j++){
        const nodeA = nodes[i], nodeB = nodes[j];
        if(nodeA.gen === nodeB.gen && nodeA.id !== nodeB.id){
          // Check if this sibling relationship is already explicitly defined
          let alreadyDefined = false;
          for (let k = 0; k < model.relationships.length; k++) {
            const r = model.relationships[k];
            if (r.type === 'sibling' &&
                r.nodes.includes(nodeA.id) &&
                r.nodes.includes(nodeB.id)) {
              alreadyDefined = true;
              break;
            }
          }

          if (!alreadyDefined) {
            const parentsA = getParentsFor(nodeA.id, false);
            const parentsB = getParentsFor(nodeB.id, false);
            if(parentsA.length === 2 && parentsB.length === 2 &&
               parentsA.every(p => parentsB.includes(p))) {
              model.relationships.push({
                type: 'sibling',
                nodes: [nodeA.id, nodeB.id].sort()
              });
            }
          }
        }
      }
    }

    // Detect half-siblings (share one parent)
    for(let i = 0; i < nodes.length; i++){
      for(let j = i + 1; j < nodes.length; j++){
        const nodeA = nodes[i], nodeB = nodes[j];
        if(nodeA.gen === nodeB.gen && nodeA.id !== nodeB.id){
          const parentsA = getParentsFor(nodeA.id, false);
          const parentsB = getParentsFor(nodeB.id, false);
          const sharedParents = parentsA.filter(p => parentsB.includes(p));
          if(sharedParents.length === 1 && (parentsA.length >= 1 || parentsB.length >= 1)){
            model.relationships.push({
              type: 'half-sibling',
              nodes: [nodeA.id, nodeB.id].sort()
            });
          }
        }
      }
    }

    // Detect grandparents (disabled)
    for(const node of nodes){
      const parents = getParentsFor(node.id, false);
      for(const parentId of parents){
        const grandparents = getParentsFor(parentId, false);
        for(const gpId of grandparents){
          if(!model.relationships.find(r => r.type === 'grandparent' &&
             r.nodes.includes(node.id) && r.nodes.includes(gpId))){
            model.relationships.push({
              type: 'grandparent',
              nodes: [gpId, node.id]
            });
          }
        }
      }
    }

    // Detect cousins
    for(let i = 0; i < nodes.length; i++){
      for(let j = i + 1; j < nodes.length; j++){
        const nodeA = nodes[i], nodeB = nodes[j];
        if(nodeA.id !== nodeB.id){
          const degree = getCousinDegree(nodeA.id, nodeB.id);
          if(degree > 0){
            const cousinType = degree === 1 ? 'cousin-1st' :
                              degree === 2 ? 'cousin-2nd' : 'cousin-distant';
            model.relationships.push({
              type: cousinType,
              nodes: [nodeA.id, nodeB.id].sort(),
              degree: degree
            });
          }
        }
      }
    }
  }

  function getCousinDegree(nodeId1, nodeId2) {
    const grandparents1 = getGrandparents(nodeId1, false);
    const grandparents2 = getGrandparents(nodeId2, false);

    // Find shared grandparents
    const sharedGrandparents = grandparents1.filter(gp => grandparents2.includes(gp));

    if(sharedGrandparents.length === 0) return 0;

    // Count generations back to shared ancestor
    const node1 = model.nodes[nodeId1];
    const node2 = model.nodes[nodeId2];
    const gpNode = model.nodes[sharedGrandparents[0]];

    if(!node1 || !node2 || !gpNode) return 0;

    const genDiff1 = node1.gen - gpNode.gen;
    const genDiff2 = node2.gen - gpNode.gen;

    // Cousins are at least 2 generations removed from shared ancestor
    const minGenDiff = Math.min(genDiff1, genDiff2);
    if(minGenDiff < 2) return 0;

    // Degree is min generations back minus 1 (grandparent = 1st cousins)
    return minGenDiff - 1;
  }

  function getGrandparents(nodeId, shouldDrawLines = true) {
   const grandparents = new Set();
   const parents = getParentsFor(nodeId, shouldDrawLines);
   for(const parentId of parents){
     const gp = getParentsFor(parentId, shouldDrawLines);
     gp.forEach(gpId => grandparents.add(gpId));
   }
   return Array.from(grandparents);
 }

// Small SVG sample of a line (dash patterns can't be drawn with a plain div)
 function legendSwatch(item, color, style) {
   const dash = (style && style.style === 'dashed') ? '6,4' : (style && style.style === 'dotted') ? '2,3' : '';
   let inner;
   if (item.type === 'parent-child') {
     const cols = ['primary','secondary','tertiary','quaternary'].map(k => LINEAGE_LINES[k].color);
     inner = cols.map((c, i) => '<line x1="' + (i*8) + '" y1="4" x2="' + (i*8+8) + '" y2="4" stroke="' + c + '" stroke-width="3"/>').join('');
   } else {
     const w = (style && style.width) ? Math.max(2, style.width + 0.5) : 3;
     inner = '<line x1="0" y1="4" x2="32" y2="4" stroke="' + color + '" stroke-width="' + w + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + ' stroke-linecap="round"/>';
   }
   return '<svg width="32" height="8" style="flex-shrink:0;">' + inner + '</svg>';
 }

 // Legend functionality for relationship types
 function updateLegend() {
   if(!legendPanel) return;
   const line = (color, dash) => '<svg width="32" height="8" style="flex-shrink:0"><line x1="1" y1="4" x2="31" y2="4" stroke="' + color + '" stroke-width="3"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/></svg>';
   const box = (fill, border) => '<span style="flex-shrink:0;width:28px;height:20px;margin:0 2px;border-radius:5px;background:' + fill + ';border:3px solid ' + border + '"></span>';
   const type = t => (RELATIONSHIP_TYPES[t] && RELATIONSHIP_TYPES[t].color) || '#90a4ae';
   const rows = [
     [line('#d32f2f'), 'Family lines', 'From parents down to their pups. Each family has its own colour and the parents\u2019 names.'],
     [line(type('partner'), '6,4'), 'Mates', 'Dashed line between partners'],
     [line('#c62828', '2,3'), 'Former mates', 'Red dotted line'],
     [box('#fff', '#4aa3e0'), 'Living wolf', ''],
     [box('#eceff1', '#90a4ae'), 'Passed away', 'Grey card'],
     [line(type('sibling'), '2,3'), 'Siblings', 'Off until ticked in View Settings'],
     [line(type('half-sibling'), '6,4'), 'Half-siblings', 'With cousin & grandparent lines'],
     [line(type('grandparent')), 'Grandparents', 'With cousin & grandparent lines'],
     [line(type('cousin-1st')), 'Cousins', 'With cousin & grandparent lines']
   ];
   legendPanel.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;font-weight:bold;font-size:15px;">Legend'
     + '<button data-close-legend title="Close" style="background:none;border:0;font-size:20px;cursor:pointer;color:inherit;">\u00d7</button></div>'
     + '<div style="display:grid;gap:9px;">'
     + rows.map(([mark, label, text]) => '<div style="display:flex;align-items:center;gap:10px;">' + mark
       + '<div><div style="font-weight:600;font-size:14px;">' + label + '</div><div style="font-size:12px;opacity:.75;">' + text + '</div></div></div>').join('')
     + '</div><div style="margin-top:8px;font-size:11px;opacity:.6;">Drag this box to move it.</div>';
   if(!legendPanel.dataset.closeWired){
     legendPanel.dataset.closeWired = '1';
     legendPanel.addEventListener('click', e => { if(e.target.closest('[data-close-legend]')) toggleLegend(); });
   }
 }

 function toggleLegend() {
   if(!legendPanel) return;
   const isVisible = legendPanel.style.display !== 'none';
   legendPanel.style.display = isVisible ? 'none' : 'block';
   if(!isVisible) keepLegendOffToolbar();
   if(btnToggleLegend){
     btnToggleLegend.textContent = isVisible ? 'Show Legend' : 'Hide Legend';
   }
   saveSettings(); // Save the visibility change
 }

 function applyReadOnlyButtons() {
   ['add-wolf', 'btn-auto-arrange', 'delete-person'].forEach(id => {
     const button = document.getElementById(id);
     if(button) button.disabled = readOnlyMode;
   });
 }

 function toggleReadonlyMode() {
   readOnlyMode = !readOnlyMode;
   if(btnToggleReadonly){
     btnToggleReadonly.textContent = readOnlyMode ? 'Read Mode' : 'Edit Mode';
   }
   applyReadOnlyButtons();
   // If a node is currently selected, update the inspector display
   if(selectedId){
     selectNode(selectedId);
   }
   saveSettings(); // Save the mode change
 }

 // Start the legend over the tree, not on top of the toolbar buttons
 function keepLegendOffToolbar() {
   const wrap = canvasWrap.getBoundingClientRect();
   if(parseFloat(legendPanel.style.top) >= wrap.top) return;
   legendPanel.style.top = (wrap.top + window.scrollY + 10) + 'px';
   legendPanel.style.left = (wrap.left + 10) + 'px';
   legendPanel.style.right = 'auto';
 }

 function showLegend() {
   if(legendPanel){
     legendPanel.style.display = 'block';
     // Restore saved position if available
     if(legendPosition.left) {
       legendPanel.style.left = legendPosition.left;
       legendPanel.style.right = 'auto'; // Ensure right doesn't interfere
     }
     if(legendPosition.top) legendPanel.style.top = legendPosition.top;
     keepLegendOffToolbar();
     if(btnToggleLegend){
       btnToggleLegend.textContent = 'Hide Legend';
     }
   }
 }

 // Legend drag and lock functionality
 let legendIsDragging = false;
 let legendDragOffset = { x: 0, y: 0 };
 let legendIsLocked = false; // Start unlocked by default
 let legendPosition = { left: 'calc(100vw - 300px)', top: '20px' }; // Default position

 function updateLegendCursor() {
   const cursor = legendIsLocked ? 'default' : 'move';
   if(legendPanel) legendPanel.style.cursor = cursor;
 }

 function initLegendDragging() {
   if(!legendPanel) return;

   // Lock/unlock toggle is now handled in updateLegend()

   // Close button
   if(btnCloseLegend){
     btnCloseLegend.addEventListener('click', () => {
       legendPanel.style.display = 'none';
       if(btnToggleLegend){
         btnToggleLegend.textContent = 'Show Legend';
       }
       saveSettings(); // Save the visibility change
     });
   }

   // Resize handle
   const resizeHandle = document.getElementById('legend-resize-handle');
   let isResizing = false;
   let resizeStart = { x: 0, y: 0, width: 0, height: 0 };

   if(resizeHandle){
     resizeHandle.addEventListener('mousedown', function(e) {
       e.preventDefault();
       e.stopPropagation();
       isResizing = true;

       var rect = legendPanel.getBoundingClientRect();
       resizeStart.x = e.clientX;
       resizeStart.y = e.clientY;
       resizeStart.width = rect.width;
       resizeStart.height = rect.height;

       document.body.style.userSelect = 'none';
       legendPanel.style.opacity = '0.9';
     });
   }

   legendPanel.addEventListener('mousedown', function(e) {
     // Prevent drag on buttons and resize handle
     if(e.target.tagName === 'BUTTON' || e.target.id === 'legend-resize-handle') return;
     if(legendIsLocked) return;

     e.preventDefault();
     legendIsDragging = true;

     var rect = legendPanel.getBoundingClientRect();
     // Convert to absolute positioning on first drag if needed
     if(legendPanel.style.left === '' || legendPanel.style.left.indexOf('calc') !== -1 || legendPanel.style.right !== ''){
       legendPanel.style.left = rect.left + 'px';
       legendPanel.style.right = 'auto';
     }
     if(legendPanel.style.top === ''){
       legendPanel.style.top = rect.top + 'px';
     }

     legendDragOffset.x = e.clientX - rect.left;
     legendDragOffset.y = e.clientY - rect.top;

     // Prevent text selection during drag
     document.body.style.userSelect = 'none';

     // Add visual feedback
     legendPanel.style.opacity = '0.9';
     legendPanel.style.boxShadow = '0 4px 16px rgba(0,0,0,0.2)';
   });

   document.addEventListener('mousemove', function(e) {
     if(isResizing){
       var deltaX = e.clientX - resizeStart.x;
       var deltaY = e.clientY - resizeStart.y;

       var newWidth = Math.max(200, resizeStart.width + deltaX);
       var newHeight = Math.max(150, resizeStart.height + deltaY);

       legendPanel.style.width = newWidth + 'px';
       legendPanel.style.height = newHeight + 'px';

       // Update legend content to reflow
       updateLegend();
       return;
     }

     if(!legendIsDragging || legendIsLocked) return;

     var newX = e.clientX - legendDragOffset.x;
     var newY = e.clientY - legendDragOffset.y;

     // Constrain to viewport bounds
     var rect = legendPanel.getBoundingClientRect();
     var maxX = window.innerWidth - rect.width;
     var maxY = window.innerHeight - rect.height;

     newX = Math.max(0, Math.min(newX, maxX));
     newY = Math.max(0, Math.min(newY, maxY));

     legendPanel.style.left = newX + 'px';
     legendPanel.style.top = newY + 'px';
   });

   document.addEventListener('mouseup', function() {
     if(isResizing){
       isResizing = false;
       legendPanel.style.opacity = '1';
       document.body.style.userSelect = '';
       return;
     }

     if(legendIsDragging){
       legendIsDragging = false;
       // Save current position
       legendPosition.left = legendPanel.style.left;
       legendPosition.top = legendPanel.style.top;
       saveSettings(); // Save the position change
       // Reset visual feedback
       legendPanel.style.opacity = '1';
       legendPanel.style.boxShadow = '0 2px 8px rgba(0,0,0,0.1)';
       document.body.style.userSelect = '';
     }
   });
 }

 // --- Family Tree Slots Management ---
 function initializeSlots() {
   // Load existing slots from localStorage
   const savedSlots = localStorage.getItem(SLOTS_KEY);
   if(savedSlots){
     try{
       familyTreeSlots = JSON.parse(savedSlots);
     }catch(e){
       console.warn('Failed to load slots:', e);
       familyTreeSlots = {};
     }
   }

   // Create the default slot only when there are no trees at all, so a deleted
   // Default Tree stays deleted
   if(Object.keys(familyTreeSlots).length === 0){
     const now = Date.now();
     familyTreeSlots['default'] = {
       name: 'Default Tree',
       model: { nodes: {}, links: [], partners: [], relationships: [] },
       createdAt: now,
       lastModified: now
     };
   }

   // Load current slot or default to 'default'
   const savedCurrentSlot = localStorage.getItem('wolfplay_current_slot');
   if(savedCurrentSlot && familyTreeSlots[savedCurrentSlot]){
     currentSlotId = savedCurrentSlot;
   } else if(!familyTreeSlots[currentSlotId]){
     currentSlotId = Object.keys(familyTreeSlots)[0];
   }

   updateSlotSelector();
   loadCurrentSlot();
 }

 // Async (modal-based) — calls onDone(slotId) on success, onDone(null) on cancel.
 function createNewSlot(onDone) {
   if(Object.keys(familyTreeSlots).length >= MAX_SLOTS){
     customAlert(`Maximum of ${MAX_SLOTS} family tree slots allowed. Please delete an existing slot before creating a new one.`);
     if(onDone) onDone(null);
     return;
   }

  customPrompt('Enter a name for the new family tree:', `Family Tree ${Object.keys(familyTreeSlots).length + 1}`, (slotName) => {
     if(!slotName || slotName.trim() === ''){ if(onDone) onDone(null); return; }

     const slotId = 'slot_' + Date.now().toString(36) + '_' + slotCounter++;
     const now = Date.now();
     const newSlot = {
       name: slotName.trim(),
       model: { nodes: {}, links: [], partners: [], relationships: [] },
       createdAt: now,
       lastModified: now
     };

     familyTreeSlots[slotId] = newSlot;
     saveSlots();
     updateSlotSelector();
     if(onDone) onDone(slotId);
   }, 'New Family Tree');
 }

 function switchToSlot(slotId) {
   if(!familyTreeSlots[slotId]) return false;
   const incomingName = familyTreeSlots[slotId].name || 'Untitled';

   // Save current slot before switching
   saveCurrentSlot();

  // Editor state belongs to the current tree, not the next one.
  undoStack = [];
  redoStack = [];
  updateUndoRedoButtons();
  deselect();
  clearMultiSelection();
  clearCompareSelection();

   // Switch to new slot
   currentSlotId = slotId;
   localStorage.setItem('wolfplay_current_slot', currentSlotId);

   // Clear current UI
   Object.keys(model.nodes).forEach(id => {
     const el = document.getElementById(id);
     if(el) el.remove();
   });

   // Load new slot
   loadCurrentSlot();

   // The pan/zoom from the PREVIOUS tree carries over otherwise — if you
   // were zoomed into a corner of a big tree, switching to a brand-new
   // empty slot leaves the camera in that same spot, so the (correctly
   // empty) new tree just looks like nothing happened at all, and a
   // wolf added afterwards would land off-screen. Recenter: fit the new
   // tree's actual content if it has any, otherwise reset to a neutral
   // default view so "Add Wolf" places the first node somewhere visible.
   if(Object.keys(model.nodes).length > 0){
     fitToScreen();
   } else {
     scale = 1; panX = 0; panY = 0;
     applyTransform();
   }

   updateSlotDisplay();
   updateSlotSelector();
   showToast(`Switched to "${incomingName}"${Object.keys(model.nodes).length === 0 ? ' — empty tree' : ''}`, '🗂');
   return true;
 }

 // Async (modal-based) — calls onDone(true|false).
 function deleteSlot(slotId, onDone) {
      if(!familyTreeSlots[slotId]){
     customAlert('Slot not found.');
     if(onDone) onDone(false);
     return;
   }

   customConfirm(`Are you sure you want to delete "${familyTreeSlots[slotId].name}"? This action cannot be undone.`, () => {
     // If deleting current slot, switch to default
     let needSwitch = (slotId === currentSlotId);
     delete familyTreeSlots[slotId];

     if(needSwitch){
      let nextId = Object.keys(familyTreeSlots)[0];
      if(!nextId){
        const now = Date.now();
        familyTreeSlots['default'] = { name: 'Default Tree', model: { nodes: {}, links: [], partners: [], relationships: [] }, createdAt: now, lastModified: now };
        nextId = 'default';
      }
      saveSlots();
      switchToSlot(nextId);
    } else {
       saveSlots();
       updateSlotSelector();
     }
     if(onDone) onDone(true);
   }, () => { if(onDone) onDone(false); });
 }

 function saveCurrentSlot() {
   if(familyTreeSlots[currentSlotId]){
     familyTreeSlots[currentSlotId].model = JSON.parse(JSON.stringify(model));
     familyTreeSlots[currentSlotId].lastModified = Date.now();
     saveSlots();
   }
 }

 function loadCurrentSlot() {
   if(familyTreeSlots[currentSlotId]){
     model = JSON.parse(JSON.stringify(familyTreeSlots[currentSlotId].model));
     ensureModelShape();
     Object.values(model.nodes).forEach(renderNode);
     drawLines();
     updateSlotDisplay();
     lastSnapshot = takeSnapshot();
   }
 }

 function saveSlots() {
   try{
     localStorage.setItem(SLOTS_KEY, JSON.stringify(familyTreeSlots));
     slotSaveFailed = false;
   }catch(e){
     console.warn('Failed to save slots:', e);
     if(saveStatus) saveStatus.textContent = 'Save failed';
     // Say so once, instead of letting work disappear on the next reload
     if(!slotSaveFailed) customAlert('Your latest changes could NOT be saved. The browser storage may be full (large uploaded pictures use a lot of it).\n\nUse Export → Export JSON now to keep a copy.');
     slotSaveFailed = true;
   }
 }

 function fmtDateTime(ts) {
   if(!ts) return '—';
   const d = new Date(ts);
   return d.toLocaleDateString(undefined, { month:'short', day:'numeric', year:'numeric' })
     + ' ' + d.toLocaleTimeString(undefined, { hour:'2-digit', minute:'2-digit' });
 }

 function updateSlotSelector() {
   // Keep the legacy <select> in sync if it exists (for backward compat)
   if(slotSelector){
     slotSelector.innerHTML = '<option value="">-- Select Slot --</option>';
     Object.keys(familyTreeSlots).forEach(slotId => {
       const option = document.createElement('option');
       option.value = slotId;
       option.textContent = familyTreeSlots[slotId].name;
       if(slotId === currentSlotId) option.selected = true;
       slotSelector.appendChild(option);
     });
   }
   renderSlotCards();
 }

 function updateSlotDisplay() {
   if(currentSlotDisplay){
     const slot = familyTreeSlots[currentSlotId];
     const slotName = slot?.name || 'Unknown';
     const ts = slot?.lastModified ? (' · ' + fmtDateTime(slot.lastModified)) : '';
     currentSlotDisplay.textContent = `📂 ${slotName}${ts}`;
   }
   // Also update the topbar slot badge
   const badge = document.getElementById('slot-badge');
   if(badge){
     const slot = familyTreeSlots[currentSlotId];
     badge.textContent = slot?.name || 'Default';
     badge.title = 'Active tree slot — click "Slots" to manage';
   }
 }

 function closeSlotsModal() {
   const modal = document.getElementById('slots-modal');
   if(modal) modal.classList.add('hidden');
 }

 function renderSlotCards() {
   const grid = document.getElementById('slots-card-grid');
   if(!grid) return;
   grid.innerHTML = '';
   const createAndSwitchSlot = () => {
     createNewSlot((newSlotId) => {
       if(newSlotId && switchToSlot(newSlotId)) closeSlotsModal();
     });
   };
   const ids = Object.keys(familyTreeSlots);
   const used = ids.length;

   ids.forEach(slotId => {
     const slot = familyTreeSlots[slotId];
     const isActive = slotId === currentSlotId;
     const wolfCount = slot.model && slot.model.nodes ? Object.keys(slot.model.nodes).length : 0;
     const card = document.createElement('div');
     card.className = 'slot-card' + (isActive ? ' slot-card--active' : '');
     card.innerHTML = `
       <div class="slot-card__header">
         ${isActive ? '<span class="slot-card__active-badge">✔ Active</span>' : ''}
         <span class="slot-card__name">${escapeHtml(slot.name || 'Untitled')}</span>
       </div>
       <div class="slot-card__meta">
         <span>🐺 ${wolfCount} ${wolfCount === 1 ? 'wolf' : 'wolves'}</span>
         <span title="Last saved">💾 ${fmtDateTime(slot.lastModified)}</span>
         ${slot.createdAt ? `<span title="Created">🗓 Created ${fmtDateTime(slot.createdAt)}</span>` : ''}
       </div>
       <div class="slot-card__actions">
         ${!isActive ? `<button class="slot-card__btn slot-card__btn--primary" data-action="switch" data-slot="${slotId}">Switch</button>` : '<span style="color:#27ae60;font-size:12px;font-weight:600;">Currently Open</span>'}
         <button class="slot-card__btn" data-action="rename" data-slot="${slotId}">Rename</button>
         ${true ? `<button class="slot-card__btn slot-card__btn--danger" data-action="delete" data-slot="${slotId}">Delete</button>` : ''}
       </div>`;
     grid.appendChild(card);
   });

   // Empty slot placeholders
   for(let i = used; i < MAX_SLOTS; i++){
     const empty = document.createElement('div');
     empty.className = 'slot-card slot-card--empty';
     empty.setAttribute('role', 'button');
     empty.setAttribute('tabindex', '0');
     empty.setAttribute('aria-label', 'Create a new family tree');
     empty.innerHTML = `
       <div class="slot-card__empty-icon">＋</div>
       <div class="slot-card__empty-label">Empty Slot</div>
       <span class="slot-card__btn slot-card__btn--primary">New Tree</span>`;
     empty.addEventListener('click', createAndSwitchSlot);
     empty.addEventListener('keydown', e => {
       if(e.key === 'Enter' || e.key === ' '){
         e.preventDefault();
         createAndSwitchSlot();
       }
     });
     grid.appendChild(empty);
   }

   // Wire up all card buttons
   grid.querySelectorAll('[data-action]').forEach(btn => {
     btn.addEventListener('click', () => {
       const action = btn.dataset.action;
       const slotId = btn.dataset.slot;
      if(action === 'switch' && switchToSlot(slotId)) closeSlotsModal();
       if(action === 'rename'){
         // Inline rename — find the name label inside this card and swap it
         // for a text input so we stay inside the slots modal (no nested appModal).
         const card = btn.closest('.slot-card');
         if(!card) return;
         const nameEl = card.querySelector('.slot-card__name');
         if(!nameEl) return;
         const slot = familyTreeSlots[slotId];
         const prev = slot.name;
         const inp = document.createElement('input');
         inp.type = 'text';
         inp.value = prev;
         inp.style.cssText = 'font-size:14px;font-weight:700;padding:3px 7px;border-radius:6px;border:2px solid #4aa3e0;width:100%;box-sizing:border-box;outline:none;';
         nameEl.replaceWith(inp);
         inp.focus(); inp.select();
         const commit = () => {
           const v = inp.value.trim();
           slot.name = v || prev;
           saveSlots();
           renderSlotCards();
           updateSlotDisplay();
         };
         inp.addEventListener('blur', commit);
         inp.addEventListener('keydown', e => {
           if(e.key === 'Enter'){ e.preventDefault(); inp.blur(); }
           if(e.key === 'Escape'){ inp.value = prev; inp.blur(); }
         });
       }
       if(action === 'delete'){ deleteSlot(slotId, (ok) => { if(ok){ renderSlotCards(); updateSlotDisplay(); } }); }
     });
   });
 }

 // --- rendering nodes ---
  function renderNode(n) {
    if(!tplPerson) return;
    let el = document.getElementById(n.id);
    if(!el){
      const clone = tplPerson.content.cloneNode(true);
      el = clone.querySelector('.person');
      el.id = n.id;
      canvas.appendChild(el);
      // selection + dragging
      el.addEventListener('click', e => {
        e.stopPropagation();
        // Ctrl / Cmd / Shift click (or Multi-Select mode) picks several wolves
        endSearch(); // a search fades the other wolves, so clicking one ends it
        if(multiSelectMode || e.shiftKey || e.ctrlKey || e.metaKey){
          pickWolf(n.id);
        } else {
          clearMultiSelection();
          selectNode(n.id);
        }
      });
      el.addEventListener('contextmenu', e => {
        e.preventDefault(); e.stopPropagation();
        if(compareSelection.includes(n.id)){
          customChoice('Right-click menu', [
            { label: 'Remove from comparison', value: 'remove' },
            { label: 'Clear all comparison', value: 'clearall' },
            { label: 'Clear sibling group', value: 'clearsibling' }
          ], (choice) => {
            if(choice === 'remove'){
              compareSelection[compareSelection.indexOf(n.id)] = null;
              Object.values(model.nodes).forEach(renderNode);
            } else if(choice === 'clearall'){
              clearComparison();
            } else if(choice === 'clearsibling'){
              customConfirm('Clear sibling group for this node and group?', () => clearSiblingGroupForNode(n.id));
            }
          });
        } else {
          customChoice('Right-click menu', [
            { label: 'Clear sibling group', value: 'clearsibling' }
          ], (choice) => {
            if(choice === 'clearsibling'){
              customConfirm('Clear sibling group for this node and group?', () => clearSiblingGroupForNode(n.id));
            }
          });
        }
      });
      makeDraggable(el);

      // Inline rename: double-click the name label to edit it in place
      // instead of having to open the inspector panel just to fix a typo.
      const labelEl0 = el.querySelector('.label');
      if(labelEl0){
        labelEl0.addEventListener('dblclick', e => {
          e.stopPropagation();
          if(el.querySelector('input.inline-edit')) return; // already editing
          const current = model.nodes[n.id];
          if(!current) return;
          const input = document.createElement('input');
          input.type = 'text';
          input.className = 'inline-edit';
          input.value = current.name || '';
          labelEl0.classList.add('editing');
          labelEl0.insertAdjacentElement('afterend', input);
          input.focus();
          input.select();
          let settled = false; // guards against commit/cancel running twice
          const commit = () => {
            if(settled) return;
            settled = true;
            input.removeEventListener('blur', commit);
            const val = input.value.trim();
            if(val) current.name = val;
            if(input.parentNode) input.remove();
            labelEl0.classList.remove('editing');
            renderNode(current);
            renderNodesReferencing(current.id);
            saveModel();
          };
          const cancel = () => {
            if(settled) return;
            settled = true;
            input.removeEventListener('blur', commit);
            if(input.parentNode) input.remove();
            labelEl0.classList.remove('editing');
          };
          input.addEventListener('keydown', ev => {
            ev.stopPropagation();
            if(ev.key === 'Enter') commit();
            else if(ev.key === 'Escape') cancel();
          });
          input.addEventListener('blur', commit);
        });
      }

      // Inline gender edit: double-click the portrait to cycle through
      // male / female / other, mirroring the quick inline rename above
      // instead of requiring a trip to the inspector's dropdown.
      const imgWrap0 = el.querySelector('.img-wrap');
      if(imgWrap0){
        imgWrap0.title = 'Double-click to cycle gender';
        imgWrap0.addEventListener('dblclick', e => {
          e.stopPropagation();
          const current = model.nodes[n.id];
          if(!current) return;
          const cycle = ['male', 'female', 'other'];
          const idx = cycle.indexOf(current.gender);
          current.gender = cycle[(idx + 1) % cycle.length];
          renderNode(current);
          saveModel();
          showToast(`Gender set to ${current.gender}`, GENDER_ICONS[current.gender]);
        });
      }
    }
    // set label to include role + gender + name
    // If this node has any partner relationship, show the partner heart icon
    // instead of the generic role icon so it's immediately clear they're mated.
    const hasPartner = model.partners.some(p => p.includes(n.id));
    const roleIcon = hasPartner ? '💞' : (ROLE_ICONS[n.role] || '');
    const genderIcon = GENDER_ICONS[n.gender] || '';
    const labelText = `${roleIcon} ${genderIcon} ${n.name || 'Unnamed'}`.trim();
    const labelEl = el.querySelector('.label');
    if(labelEl) labelEl.textContent = labelText;
    // Shown instead of the card details when zoomed out
    el.dataset.bigName = String(n.name || 'Unnamed').replace(/^[^\p{L}\p{N}]+/u, '').replace(/^(\d+)\s+/, '$1\n');
    // Long words get slightly smaller letters so they aren't split
    const longest = Math.max(...el.dataset.bigName.split(/\s+|(?<=-)/).map(w => w.length), 1);
    el.style.setProperty('--name-max', Math.min(32, Math.floor(180 / (longest * 0.62))) + 'px');

    // If template has separate name span, set it (some versions used .label only)
    const nameSpan = el.querySelector('.name');
    if(nameSpan) nameSpan.textContent = n.name || '';

    el.classList.toggle('has-picture', !!n.img);
    el.style.setProperty('--pic', n.img ? 'url("' + String(n.img).replace(/["\\\n]/g, '') + '")' : 'none');
    const imgEl = el.querySelector('img');
    applyPictureCrop(el, imgEl, n);
    if(imgEl) {
      if(n.img){
        imgEl.src = n.img;
        imgEl.style.display = 'block';
      } else {
        // Hide img to show img-wrap background color
        imgEl.style.display = 'none';
      }
    }

    el.style.left = (n.x ?? 0) + 'px';
    el.style.top  = (n.y ?? 0) + 'px';

    // update lines after images/size changes
    const imgEl2 = el.querySelector('img');
    if(imgEl2){
      if(!imgEl2.complete){
        imgEl2.addEventListener('load', drawLines);
        imgEl2.addEventListener('error', drawLines);
      }
    }
    // redraw after render
    drawLines();

    // Apply custom color to border and background
    const imgWrap = el.querySelector('.img-wrap');
    if(imgWrap) {
      // Use node color for border, lineage colors are for connecting lines
      imgWrap.style.borderColor = n.color || '#4aa3e0';
      imgWrap.style.backgroundColor = n.bgColor || '#ffffff';
    }
    // apply shape class: per-node shape overrides global
    const shape = (n.shape && n.shape !== 'default') ? n.shape : globalShape;
    if(imgWrap){
      imgWrap.classList.remove('shape-circle','shape-square');
      imgWrap.classList.add(shape === 'square' ? 'shape-square' : 'shape-circle');
    }

    // Pack label
    const packLabel = el.querySelector('.pack-label');
    if(packLabel){
      if(n.pack){
        packLabel.textContent = n.pack;
        packLabel.classList.remove('hidden');
      } else {
        packLabel.classList.add('hidden');
      }
    }

    // Status text
    const statusText = el.querySelector('.status-text');
    if(statusText){
      let status = '';
      if(n.passed) status = 'Passed Away';
      else if(n.former) status = 'Former';
      
      if(status){
        statusText.textContent = status;
        statusText.classList.remove('hidden');
      } else {
        statusText.classList.add('hidden');
      }
    }

    // Generation / status label.
    // This used to just print the node's creation-time "role" field
    // (e.g. "Child"), which stuck around forever even after that node
    // gained siblings, children, or a partner of its own — making a node
    // that's clearly part of a sibling group still read as a lone "Child".
    // Instead this is now computed fresh from the actual graph every time,
    // so it always reflects the node's current relationships.
    const genLabel = el.querySelector('.gen-label');
    if(genLabel){
      genLabel.textContent = `Gen ${genText(n.id)} — ${describeNodeStatus(n)}`;
      if(showGenLabels) genLabel.classList.remove('hidden'); else genLabel.classList.add('hidden');
    }

    // Age label - show season-based age under pack label
    let ageLabel = el.querySelector('.age-label');
    if(!ageLabel){
      ageLabel = document.createElement('span');
      ageLabel.className = 'age-label';
      el.querySelector('.label')?.after(ageLabel);
    }
    if(ageLabel){
      const hasSeason = typeof n.birthSeasonStep === 'number';
      const age = getNodeAge(n);
      if(age !== null){
        ageLabel.textContent = (n.passed ? 'Died at ' : 'Age ') + age + (bornText(n) ? ' ' + String.fromCharCode(183) + ' Born ' + bornText(n) : '');
        ageLabel.style.display = 'block';
      } else {
        ageLabel.style.display = 'none';
      }
    }

    // badges
    const passedBadge = el.querySelector('.badge.passed');
    const formerBadge = el.querySelector('.badge.former');
    const siblingBadge = el.querySelector('.badge.sibling');
    const partnerBadge = el.querySelector('.badge.partner');
    if(passedBadge) passedBadge.classList.toggle('hidden', !n.passed);
    if(formerBadge) formerBadge.classList.toggle('hidden', !n.former);
    if(siblingBadge) siblingBadge.classList.add('hidden');
    
    // Partner badge: show if node has any partners, with status indicators
    if(partnerBadge) {
      const partnerPairs = model.partners.filter(p => p.includes(n.id));
      const hasPartners = partnerPairs.length > 0;
      partnerBadge.classList.toggle('hidden', !hasPartners);
      
      if(hasPartners) {
        // Check status of partners AND the node itself
        let hasPassedPartner = false;
        let hasFormerPartner = false;
        
        // Check if the node itself is passed or former
        if(n.passed) hasPassedPartner = true;
        if(n.former) hasFormerPartner = true;
        
        // Also check status of partners
        partnerPairs.forEach(pair => {
          const partnerId = pair[0] === n.id ? pair[1] : pair[0];
          const partnerNode = model.nodes[partnerId];
          if(partnerNode) {
            if(partnerNode.passed) hasPassedPartner = true;
            if(partnerNode.former) hasFormerPartner = true;
          }
        });
        
        // Explicitly clear all status classes first
        partnerBadge.classList.remove('passed-partner', 'former-partner');
        
        // Apply status classes based on actual state
        if(hasPassedPartner) {
          partnerBadge.classList.add('passed-partner');
          partnerBadge.textContent = '⚰️';
        } else if(hasFormerPartner) {
          partnerBadge.classList.add('former-partner');
          partnerBadge.textContent = '💔';
        } else {
          partnerBadge.textContent = '💕';
        }
      } else {
        // Remove status classes when no partners
        partnerBadge.classList.remove('passed-partner', 'former-partner');
        partnerBadge.textContent = '💕';
      }
    }
    
    el.classList.toggle('passed', !!n.passed);
    el.classList.toggle('former', !!n.former);
    
    // Add visual indicator for comparison selection
    el.classList.toggle('comparing', compareSelection.includes(n.id));

    // compute sibling status: only show when an explicit siblingGroup is assigned
    if(siblingBadge){
      if(n.siblingGroup){
        // count other members in same siblingGroup and same generation
        const members = Object.values(model.nodes).filter(m => m.siblingGroup === n.siblingGroup && m.id !== n.id && m.gen === n.gen);
        if(members.length > 0){
          siblingBadge.textContent = `Sibling (${members.length})`;
          siblingBadge.classList.remove('hidden');
        } else {
          siblingBadge.classList.add('hidden');
        }
      } else {
        siblingBadge.classList.add('hidden');
      }
    }

    // Display litter badge if present
    let litterBadge = el.querySelector('.litter-badge');
    if(n.litter){
      if(!litterBadge){
        litterBadge = document.createElement('div');
        litterBadge.className = 'litter-badge';
        el.appendChild(litterBadge);
      }
      litterBadge.textContent = n.litter;
      litterBadge.style.display = '';
    } else if(litterBadge){
      litterBadge.style.display = 'none';
    }
    // ensure multi-selected visual state matches selection set
    if(el) el.classList.toggle('multi-selected', multiSelection.has(n.id));
  }



  // helper: derive a node's bounding box in canvas coordinates by
  // looking at the rendered element.  this guarantees that lines are
  // drawn to the visual centre of the entire card (including image,
  // labels, padding, etc.) even if CSS or nodeSize changes.  We convert
  // from client pixels back to canvas space by undoing the current
  // pan/scale transform.

  function makeSvgLine(x1, y1, x2, y2, { color, width, dash, opacity }){
    const line = document.createElementNS('http://www.w3.org/2000/svg','line');
    line.setAttribute('x1', x1);
    line.setAttribute('y1', y1);
    line.setAttribute('x2', x2);
    line.setAttribute('y2', y2);
    line.setAttribute('stroke', color);
    line.setAttribute('stroke-width', width);
    line.setAttribute('stroke-linecap', 'round');
    if(dash) line.setAttribute('stroke-dasharray', dash);
    if(opacity) line.setAttribute('opacity', opacity);
    return line;
  }

  // Which founding bloodline each wolf carries. Every wolf with no recorded
  // parents starts its own colour; a child carries its father's bloodline (or
  // its first parent's if there is no father). Result: node id -> 0,1,2,...
  function computeBloodlineIndex() {
    const ids = Object.keys(model.nodes);
    const parentsOf = {};
    ids.forEach(id => parentsOf[id] = []);
    model.links.forEach(([p, c]) => { if (model.nodes[p] && model.nodes[c]) parentsOf[c].push(p); });
    const roots = ids.filter(id => !parentsOf[id].length).sort();
    const rootIdx = {};
    roots.forEach((id, i) => rootIdx[id] = i);
    const memo = {}, visiting = new Set();
    function branch(id) {
      if (memo[id] !== undefined) return memo[id];
      if (visiting.has(id)) return 0;
      visiting.add(id);
      const ps = parentsOf[id];
      let r;
      if (!ps.length) r = rootIdx[id] || 0;
      else r = branch(ps.find(p => model.nodes[p].gender === 'male') || ps[0]);
      visiting.delete(id);
      memo[id] = r;
      return r;
    }
    ids.forEach(branch);
    return memo;
  }

  // Pointing at (or selecting) a wolf fades every family it isn't part of
  let hoverWolfId = null;
  // A wolf and everyone descended from it
  function lineOf(id){
    const line = new Set(model.nodes[id] ? [id] : []);
    line.forEach(parent => model.links.forEach(l => { if(l[0] === parent && model.nodes[l[1]]) line.add(l[1]); }));
    return line;
  }
  const LIT_KINDS = ['down', 'up', 'sib', 'mate'];
  let litOn = { down: true, up: false, sib: true, mate: true };
  try{ litOn = Object.assign(litOn, JSON.parse(localStorage.getItem('wolfplay_highlight')) || {}); }catch(e){}

  // Who belongs to each coloured group for this wolf
  function familyGroups(id){
    const groups = { down: new Set(), up: new Set(), sib: new Set(), mate: new Set() };
    if(!model.nodes[id]) return groups;
    const parentsOf = child => model.links.filter(l => l[1] === child && model.nodes[l[0]]).map(l => l[0]);
    const ancestorsOf = who => {
      const found = new Set(parentsOf(who));
      found.forEach(one => parentsOf(one).forEach(p => found.add(p)));
      return found;
    };
    const siblingsOf = who => {
      const mine = parentsOf(who);
      return Object.keys(model.nodes).filter(o => o !== who && parentsOf(o).some(p => mine.includes(p)));
    };
    const addLine = (set, who) => lineOf(who).forEach(i => set.add(i));
    addLine(groups.down, id);
    ancestorsOf(id).forEach(i => groups.up.add(i));
    siblingsOf(id).forEach(i => addLine(groups.sib, i));
    model.partners.filter(p => p.includes(id)).forEach(p => {
      const mate = p[0] === id ? p[1] : p[0];
      if(!model.nodes[mate] || model.nodes[mate].formerPartner || model.nodes[id].formerPartner) return;
      addLine(groups.mate, mate);
      ancestorsOf(mate).forEach(i => groups.mate.add(i));
      siblingsOf(mate).forEach(i => addLine(groups.mate, i));
    });
    LIT_KINDS.forEach(k => groups[k].delete(id));
    return groups;
  }

  function applyFamilyFocus(){
    if(!svg) return;
    const groups = familyGroups(selectedId);
    const colourOf = new Map();
    LIT_KINDS.forEach(kind => {
      if(litOn[kind]) groups[kind].forEach(i => { if(!colourOf.has(i)) colourOf.set(i, kind); });
    });
    const showing = colourOf.size > 0;
    document.querySelectorAll('#canvas .person').forEach(card => {
      const kind = card.id === selectedId ? null : colourOf.get(card.id);
      LIT_KINDS.forEach(k => card.classList.toggle('lit-' + k, kind === k));
      card.classList.toggle('off-line', showing && !kind && card.id !== selectedId
        && !model.partners.some(p => p.includes(card.id) && p.includes(selectedId)));
    });
    document.querySelectorAll('[data-lit]').forEach(button => {
      const kind = button.dataset.lit;
      button.classList.toggle('on', !!litOn[kind]);
      button.setAttribute('aria-pressed', String(!!litOn[kind]));
      button.querySelector('b').textContent = groups[kind].size;
    });
    const id = hoverWolfId && hoverWolfId !== selectedId ? hoverWolfId : selectedId;
    const inFamily = el => {
      const fam = el.dataset.fam.split(' ');
      return fam.includes(id) || (id === selectedId && showing
        && fam.filter(i => i === selectedId || colourOf.has(i)).length > 1);
    };
    const lines = Array.from(svg.querySelectorAll('[data-fam]'));
    const any = id && lines.some(inFamily);
    lines.forEach(el => {
      el.style.opacity = !any || inFamily(el) ? '' : '0.1';
      el.classList.toggle('show', !!any && inFamily(el));
    });
  }
  function setLit(changes){
    Object.assign(litOn, changes);
    try{ localStorage.setItem('wolfplay_highlight', JSON.stringify(litOn)); }catch(e){}
    applyFamilyFocus();
  }
  document.querySelectorAll('[data-lit]').forEach(button =>
    button.addEventListener('click', () => setLit({ [button.dataset.lit]: !litOn[button.dataset.lit] })));
  const btnLitOff = document.getElementById('btn-lit-off');
  if(btnLitOff) btnLitOff.addEventListener('click', () => setLit({ down: false, up: false, sib: false, mate: false }));
  if(canvas){
    canvas.addEventListener('mouseover', e => {
      const card = e.target.closest('.person');
      const id = card ? card.id : null;
      if(id !== hoverWolfId){ hoverWolfId = id; applyFamilyFocus(); showWolfInfo(card, e.buttons); }
    });
    canvas.addEventListener('mouseleave', () => { hoverWolfId = null; applyFamilyFocus(); showWolfInfo(null); });
    canvas.addEventListener('mousedown', () => showWolfInfo(null)); // out of the way while dragging
  }
  document.addEventListener('click', () => setTimeout(applyFamilyFocus, 0));

  // A large box about the wolf under the mouse, the same size at any zoom
  function showWolfInfo(card, buttons){
    let box = document.getElementById('wolf-info');
    if(!box){
      box = document.createElement('div');
      box.id = 'wolf-info';
      document.body.appendChild(box);
    }
    const n = card && !buttons && model.nodes[card.id];
    box.hidden = !n;
    if(!n) return;
    box.textContent = '';
    const add = (tag, text) => { const el = document.createElement(tag); el.textContent = text; box.appendChild(el); };
    const names = ids => [...new Set(ids)].filter(i => model.nodes[i]).map(i => model.nodes[i].name || 'Unnamed').join(', ');
    add('h3', n.name || 'Unnamed');
    if(n.img){
      const frame = document.createElement('div'), big = document.createElement('img');
      frame.className = 'info-picture';
      big.src = n.img;
      big.alt = '';
      applyPictureCrop(null, big, n);
      frame.appendChild(big);
      box.appendChild(frame);
    }
    const facts = ['Gen ' + genText(n.id), n.gender === 'male' ? 'Male' : n.gender === 'female' ? 'Female' : '', n.passed ? 'Passed away' : ''].filter(Boolean);
    if(facts.length) add('p', facts.join(' · '));
    const age = getNodeAge(n);
    if(age !== null) add('p', (n.passed ? 'Died at age ' : 'Age ') + age);
    if(bornText(n)) add('p', 'Born ' + bornText(n) + ' (' + longDate(n.birthDate) + ')');
    const parents = names(model.links.filter(l => l[1] === n.id).map(l => l[0]));
    const mates = names(model.partners.filter(p => p.includes(n.id)).map(p => p[0] === n.id ? p[1] : p[0]));
    const pups = names(model.links.filter(l => l[0] === n.id).map(l => l[1]));
    [['Parents', parents], ['Mate', mates], ['Pups', pups]].forEach(([title, list]) => {
      if(!list) return;
      add('h4', title);
      add('p', list);
    });
    const r = card.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
    let left = r.right + 12;
    if(left + w > window.innerWidth - 8) left = r.left - w - 12;
    box.style.left = Math.max(8, left) + 'px';
    box.style.top = Math.max(8, Math.min(r.top, window.innerHeight - h - 8)) + 'px';
  }

  function drawLines() {
    if(!svg) return;
    svg.innerHTML = '';
    detectRelationships();

    // --- parent-child relationships -----------------------------------
    // Drawn like a family tree chart: down from the parents to a shared bar,
    // then down to each child. Families in the same gap get their own bar
    // height and colour so they can be told apart.
    const box = id => {
      const el = document.getElementById(id), n = model.nodes[id];
      if(el) return { x: el.offsetLeft + el.offsetWidth / 2, top: el.offsetTop, bottom: el.offsetTop + el.offsetHeight };
      return { x: n.x + nodeSize / 2, top: n.y, bottom: n.y + nodeSize };
    };
    const parentsByChild = {};
    model.links.forEach(([a, b]) => {
      if(isParentLineHidden(a, b) || !model.nodes[a] || !model.nodes[b]) return;
      (parentsByChild[b] = parentsByChild[b] || []).push(a);
    });
    const families = {};
    Object.keys(parentsByChild).forEach(child => {
      const parents = parentsByChild[child].slice().sort();
      const key = parents.join('|') + '@' + Math.round(box(child).top / 40);
      (families[key] = families[key] || { parents, children: [] }).children.push(child);
    });
    const gaps = {};
    Object.values(families).forEach(f => {
      f.childTop = Math.min(...f.children.map(id => box(id).top));
      f.parentBottom = Math.max(...f.parents.map(id => box(id).bottom));
      f.left = Math.min(...f.parents.map(id => box(id).x));
      const gap = Math.round(f.childTop / 40);
      (gaps[gap] = gaps[gap] || []).push(f);
    });
    // Colours easy to tell apart; each family keeps one for its lines and name
    const FAMILY_COLORS = ['#d32f2f','#1565c0','#2e7d32','#ef6c00','#7b1fa2','#00838f','#c2185b','#5d4037','#827717','#283593'];
    let familyCount = 0;
    const plainName = id => String(model.nodes[id].name || 'Unnamed').replace(/^[^\p{L}\p{N}]+/u, '').replace(/^\d+\s+/, '');
    Object.values(gaps).forEach(list => {
      list.sort((a, b) => a.left - b.left);
      // A parent two or more generations up is "far": its long line only shows on
      // hover. Judged by generation, not pixels, so moving a card never hides a line.
      const isFar = (f, id) => {
        const up = (model.nodes[f.children[0]].gen || 0) - (model.nodes[id].gen || 0);
        return up >= 2;
      };
      const near = list.flatMap(f => f.parents.filter(id => !isFar(f, id)).map(id => box(id).bottom));
      list.forEach((f, i) => {
        const to = f.childTop;
        const from = near.length ? Math.max(...near) : to - 110;
        const barY = to > from + 10 ? from + (to - from) * (i + 1) / (list.length + 1) : to - 12;
        const first = model.nodes[f.children[0]];
        const manual = showLineageLines && first.lineageLine && first.lineageLine !== 'auto' && LINEAGE_LINES[first.lineageLine];
        const color = manual ? manual.color : FAMILY_COLORS[familyCount++ % FAMILY_COLORS.length];
        const style = { color, width: 2.5 };
        const members = f.parents.concat(f.children).join(' ');
        const add = (el, long) => { el.dataset.fam = members; if(long) el.classList.add('long-line'); svg.appendChild(el); };
        const xs = [], farXs = [];
        f.parents.forEach(id => {
          const p = box(id), far = isFar(f, id);
          (far ? farXs : xs).push(p.x);
          add(makeSvgLine(p.x, p.bottom, p.x, barY, style), far);
        });
        f.children.forEach(id => { const c = box(id); xs.push(c.x); add(makeSvgLine(c.x, barY, c.x, c.top, style)); });
        add(makeSvgLine(Math.min(...xs), barY, Math.max(...xs), barY, style));
        if(farXs.length) add(makeSvgLine(Math.min(...xs, ...farXs), barY, Math.max(...xs, ...farXs), barY, style), true);

        // The parents' names, written on their bar beside the first pup
        const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        label.setAttribute('x', Math.min(...f.children.map(id => box(id).x)) + 6);
        label.setAttribute('y', barY - 4);
        label.setAttribute('class', 'family-label');
        label.setAttribute('fill', color);
        label.textContent = (farXs.length ? '↑ ' : '') + f.parents.map(plainName).join(' & ');
        add(label);
      });
    });
    applyFamilyFocus();

    // --- partner / mate relationships ----------------------------------
    // Side-to-side (not center-to-center) so the line sits in the gap
    // between the two circles instead of cutting across both of them.
    // Former / deceased partners get a distinct faded style.
    model.partners.forEach(([a,b]) => {
      const A = model.nodes[a], B = model.nodes[b];
      if(!A || !B) return;
      const { start, end } = getSideAnchors(A, B);
      const isFormer = !!(A.formerPartner || B.formerPartner);
      const isDeceased = !!(A.passed || B.passed);
      const style = RELATIONSHIP_TYPES.partner;
      const mateLine = svg.appendChild(makeSvgLine(start.x, start.y, end.x, end.y, {
        color: isFormer ? '#c62828' : style.color,
        width: style.width,
        dash: isFormer ? '2,3' : '6,4',
        opacity: isFormer ? 0.85 : (isDeceased ? 0.7 : 1)
      }));
      if(Math.abs(A.x - B.x) > 700 || Math.abs(A.y - B.y) > 120){
        mateLine.dataset.fam = a + ' ' + b;
        mateLine.classList.add('long-line');
      }
    });

    // --- sibling lines (always shown for every detected/explicit pair) -
    // Thin dotted line, side-to-side, in the sibling color. Previously
    // this only rendered for the *selected* node, which is why lines
    // "appeared" only after clicking/dragging a node — now every sibling
    // pair is drawn every pass, independent of selection, if enabled.
    if(showSiblingLines){
      const siblingPairs = new Set();
      model.relationships.forEach(rel => {
        if(rel.type !== 'sibling') return;
        const [id1, id2] = rel.nodes;
        const key = [id1,id2].sort().join('|');
        if(siblingPairs.has(key)) return;
        siblingPairs.add(key);
        const A = model.nodes[id1], B = model.nodes[id2];
        if(!A || !B) return;
        const { start, end } = getSideAnchors(A, B);
        const style = RELATIONSHIP_TYPES.sibling;
        svg.appendChild(makeSvgLine(start.x, start.y, end.x, end.y, {
          color: style.color, width: style.width, dash: '1,4'
        }));
      });
    }

    // --- extended relationships (half-sibling, cousins, grandparent) ---
    // Off unless ticked in View Settings: on a big tree these cross everything
    if(showExtendedLines) model.relationships.forEach(rel => {
      if(rel.type === 'sibling') return; // handled above
      const style = RELATIONSHIP_TYPES[rel.type];
      if(!style) return;
      const [id1,id2] = rel.nodes;
      const A = model.nodes[id1], B = model.nodes[id2];
      if(!A || !B) return;
      const { start, end } = getSideAnchors(A, B);
      let dash = null;
      if(style.style === 'dashed') dash = '6,4';
      else if(style.style === 'dotted') dash = '2,3';
      svg.appendChild(makeSvgLine(start.x, start.y, end.x, end.y, {
        color: style.color, width: style.width, dash, opacity: 0.85
      }));
    });
  }

  // --- create / delete / links ---
  function createNode(opts = {}) {
    const id = opts.id || uid();
    const suggestedRole = opts.role || 'Son';
    const node = {
      id,
      name: opts.name || 'New Wolf',
      role: suggestedRole,
      gender: opts.gender || 'other',
      x: (typeof opts.x !== 'undefined') ? opts.x : getDefaultXPosition(opts.gen || 2),
      y: (typeof opts.y !== 'undefined') ? opts.y : genY[2], // Default Y position
      gen: opts.gen || 2, // Will be recalculated
      img: opts.img || '',
      passed: !!opts.passed,
      former: !!opts.former,
      pack: opts.pack || '',
      litter: opts.litter || '',
      birthDate: opts.birthDate || '',
      deathDate: opts.deathDate || '',
      color: opts.color || '#4aa3e0',
      bgColor: opts.bgColor || '#ffffff',
      rank: opts.rank || '',
      coat: opts.coat || '',
      skills: opts.skills || '',
      notes: opts.notes || '',
      profileLink: opts.profileLink || '',
      lineageLine: opts.lineageLine || 'auto', // 'auto' = colour by bloodline
      shape: opts.shape || 'default'
    };
    model.nodes[id] = node;

    // Recalculate generations for all nodes after adding the new one
    recalculateGenerations();

    // Update position based on calculated generation, unless preserveY is set
    if(!opts.preserveY){
      node.y = genY[node.gen] || node.y;
    }
    renderNode(node);
    scheduleDrawLines();
    if(!opts.skipSave) saveModel();
    return id;
  }

  // Helper function to get a good default X position for new nodes
  function getDefaultXPosition(targetGen) {
    // Find all nodes in the target generation
    const genNodes = Object.values(model.nodes).filter(n => n.gen === targetGen);

    if (genNodes.length === 0) {
      return 520; // Default center position
    }

    // Find the rightmost position in this generation
    const rightmostX = Math.max(...genNodes.map(n => n.x || 0));
    return rightmostX + 140; // Position to the right
  }

  // Removes one person and their links WITHOUT saving or redrawing.
  function removeNodeData(id) {
    const parents = model.links.filter(l => l[1] === id).map(l => l[0]);
    // remove links & partner pairs referencing node
    model.links = model.links.filter(l => l[0] !== id && l[1] !== id);
    model.partners = model.partners.filter(p => !(p[0] === id || p[1] === id));
    model.hiddenParentLines = model.hiddenParentLines.filter(key => {
      const [pid, cid] = key.split('|');
      return pid !== id && cid !== id;
    });
    const el = document.getElementById(id);
    if(el) el.remove();
    delete model.nodes[id];
    if(selectedId === id) deselect();
  }

  function deleteNode(id) {
    deleteNodes([id]);
  }

  // Removes several people in one step (one save, one undo entry).
  function deleteNodes(ids) {
    ids.forEach(id => removeNodeData(id));
    clearMultiSelection();
    recalculateGenerations();
    scheduleDrawLines();
    saveModel();
  }


  // Add a sibling for the selected node (connected only to selected node, not parents)
  function addSiblingForSelected() {
    if(!selectedId) return;
    const sel = model.nodes[selectedId];
    if(!sel) return;

    // Find all existing siblings of the selected node (explicit sibling relationships)
    const existingSiblings = [];
    model.relationships
      .filter(r => r.type === 'sibling' && r.nodes.includes(selectedId))
      .forEach(r => {
        r.nodes.forEach(id => {
          if (id !== selectedId) existingSiblings.push(id);
        });
      });
    const existingSiblingNodes = existingSiblings
      .map(id => model.nodes[id])
      .filter(n => n);

    // Position new sibling to the right of all existing siblings, at same Y as selected
    let newX = sel.x + 140;
    if (existingSiblingNodes.length > 0) {
      // Find the rightmost sibling
      const rightmostX = Math.max(...existingSiblingNodes.map(n => n.x || 0));
      newX = rightmostX + 140;
    }

    const newY = sel.y; // Same Y position as selected node

    const sibling = createNode({
      name:'Sibling',
      gen: sel.gen, // Same generation as selected
      x: newX,
      y: newY,
      preserveY: true, // Don't override Y position
      skipSave: true
    });

    // Add explicit sibling relationship between selected node and new sibling
    model.relationships.push({
      type: 'sibling',
      nodes: [selectedId, sibling].sort()
    });

    // Connect the new sibling to ALL selected nodes (selectedId + multiSelection)
    const allSelectedIds = [selectedId, ...Array.from(multiSelection)];
    allSelectedIds.forEach(otherId => {
      if (otherId !== sibling) {
        // Check if relationship already exists
        const existingRel = model.relationships.find(r =>
          r.type === 'sibling' &&
          r.nodes.includes(otherId) &&
          r.nodes.includes(sibling)
        );
        if (!existingRel) {
          model.relationships.push({
            type: 'sibling',
            nodes: [otherId, sibling].sort()
          });
        }
      }
    });

    // Also connect all selected nodes to each other if they're not already connected
    for (let i = 0; i < allSelectedIds.length; i++) {
      for (let j = i + 1; j < allSelectedIds.length; j++) {
        const id1 = allSelectedIds[i];
        const id2 = allSelectedIds[j];
        // Check if relationship already exists
        const existingRel = model.relationships.find(r =>
          r.type === 'sibling' &&
          r.nodes.includes(id1) &&
          r.nodes.includes(id2)
        );
        if (!existingRel) {
          model.relationships.push({
            type: 'sibling',
            nodes: [id1, id2].sort()
          });
        }
      }
    }

    // A "sibling" is only meaningfully a sibling if it actually shares a
    // parent — previously this only recorded an abstract "sibling"
    // relationship with no real parent-child links, so the new node had
    // no parents in the graph at all. The very next recalculateGenerations()
    // call (triggered by almost any other edit) would then treat it as a
    // root and reset it to Gen 0, and its label would never say "Child of"
    // anyone because it genuinely wasn't linked to any parent.
    // Fix: copy every real parent link from each selected node onto the
    // new sibling, so it shares the same parent(s) in the actual graph.
    const parentIdsToCopy = new Set();
    allSelectedIds.forEach(otherId => {
      getParentsFor(otherId, false).forEach(pid => parentIdsToCopy.add(pid));
    });
    parentIdsToCopy.forEach(pid => {
      const alreadyLinked = model.links.some(l => l[0] === pid && l[1] === sibling);
      if(!alreadyLinked) model.links.push([pid, sibling]);
      // The new sibling is already visually connected to the family via
      // the dotted sibling line to the node(s) it was added from, so don't
      // also draw a direct line to the shared parent(s) — that's what was
      // producing the messy crossed lines.
      hideParentLine(pid, sibling);
    });

    // Recalculate generations now that real links exist, and refresh every
    // node's label (siblings, parents, and this new node all need their
    // "Gen N — ..." status line to reflect the change immediately).
    recalculateGenerations();
    Object.values(model.nodes).forEach(renderNode);
    scheduleDrawLines();
    saveModel();
    selectNode(sibling);
    return sibling;
  }

  // Helper: return parent ids for a node, fix reversed links found in the model
  function getParentsFor(nodeId, shouldDrawLines = true) {
    // model.links entries are always stored as [parentId, childId]. A node's
    // parents are simply every link where this node is the CHILD (position 1).
    // A link where this node is in position 0 means this node is a PARENT of
    // someone else — that says nothing about *this* node's own parents, and
    // must never be reinterpreted or rewritten here (that previously swapped
    // real parent/child pairs any time this function ran on a parent node).
    const parents = [];
    for(let i = 0; i < model.links.length; i++){
      const l = model.links[i];
      if(l[1] === nodeId){
        parents.push(l[0]);
      }
    }
    return Array.from(new Set(parents));
  }

  // Add an unconnected wolf (stranger/lone wolf) - no automatic linking
  function addUnconnectedWolf() {
    // Use selected generation as reference, or default to 'Son'
    const refGen = selectedId ? model.nodes[selectedId].gen : 'Son';
    const wolfId = createNode({
      name:'Lone Wolf',
      role:'Unknown',
      gen: refGen,
      x: (selectedId ? model.nodes[selectedId].x : 520) + 100,
      skipSave: true
    });
    // No automatic linking - user can connect later using Link Relatives
    renderNode(model.nodes[wolfId]);
    selectNode(wolfId);
    return wolfId;
  }

  // Add a grandparent for the selected node
  function addGrandparentForSelected() {
    if(!selectedId) return;
    const sel = model.nodes[selectedId];
    if(!sel) return;

    // Grandparents are 2 generations back (gen - 2)
    const gpGenNumber = Math.max(0, sel.gen - 2);
    const gpGen = GEN_TO_DEFAULT_ROLE[gpGenNumber] || 'Grandfather';
    const gpId = createNode({
      name: 'Grandparent',
      role: 'Parent',
      gen: gpGen,
      x: sel.x - 200,
      skipSave: true
    });

    // Connect grandparent to a parent of the selected node
    const parents = getParentsFor(selectedId);
    if(parents.length > 0){
      // Connect to first parent found
      model.links.push([gpId, parents[0]]);
      // Recalculate generations after adding relationship
      recalculateGenerations();
    }

    renderNode(model.nodes[gpId]);
    scheduleDrawLines();
    saveModel();
    selectNode(gpId);
    return gpId;
  }

  // Add a cousin for the selected node
  function addCousinForSelected() {
    if(!selectedId) return;
    const sel = model.nodes[selectedId];
    if(!sel) return;

    // Cousins are same generation, need to find a shared grandparent
    const grandparents = getGrandparents(selectedId);
    let cousinGen = sel.gen; // Same generation as selected

    const cousinId = createNode({
      name: 'Cousin',
      role: 'Child',
      gen: cousinGen,
      x: sel.x + 200,
      skipSave: true
    });

    // If we have grandparents, connect cousin through them
    if(grandparents.length > 0){
      // Find a parent of the grandparent (aunt/uncle)
      const gpNode = model.nodes[grandparents[0]];
      if(gpNode){
        // Create an aunt/uncle first, then connect cousin to them
        const auntUncleGenNumber = gpNode.gen + 1;
        const auntUncleGen = GEN_TO_DEFAULT_ROLE[auntUncleGenNumber] || 'Father';
        const auntUncleId = createNode({
          name: 'Aunt/Uncle',
          role: 'Parent',
          gen: auntUncleGen,
          x: gpNode.x + 150,
          skipSave: true
        });

        model.links.push([grandparents[0], auntUncleId]); // GP -> Aunt/Uncle
        model.links.push([auntUncleId, cousinId]); // Aunt/Uncle -> Cousin
      }
    }

    renderNode(model.nodes[cousinId]);
    scheduleDrawLines();
    saveModel();
    selectNode(cousinId);
    return cousinId;
  }

  // Add a half-sibling for the selected node
  function addHalfSiblingForSelected() {
    if(!selectedId) return;
    const sel = model.nodes[selectedId];
    if(!sel) return;

    // Half-siblings share exactly one parent
    const parents = getParentsFor(selectedId);
    let halfSiblingGen = sel.gen; // Same role

    const halfSiblingId = createNode({
      name: 'Half-Sibling',
      role: 'Child',
      gen: halfSiblingGen,
      x: sel.x + 150,
      skipSave: true
    });

    // Connect to only one parent
    if(parents.length > 0){
      model.links.push([parents[0], halfSiblingId]);
      // Suppress the direct parent line for the same reason as full
      // siblings above: the half-sibling relationship line (drawn once
      // detectRelationships() notices the shared parent) already connects
      // it to the selected node, so a second direct line to the shared
      // parent is redundant clutter.
      hideParentLine(parents[0], halfSiblingId);
    }

    recalculateGenerations();
    Object.values(model.nodes).forEach(renderNode);
    scheduleDrawLines();
    saveModel();
    selectNode(halfSiblingId);
    return halfSiblingId;
  }


  // add partner pair and align them
  function addParentPair(centerX=520, gen=1) {
    const left = createNode({ name:'Parent', role:'Parent', gender:'male', gen, x:centerX-120 });
    const right = createNode({ name:'Parent', role:'Parent', gender:'female', gen, x:centerX+120 });
    model.partners.push([left,right]);
    alignPartners(left,right);
    renderNode(model.nodes[left]);
    renderNode(model.nodes[right]);
    scheduleDrawLines();
    saveModel();
    return [left,right];
  }

  function alignPartners(a,b) {
    const A = model.nodes[a], B = model.nodes[b];
    if(!A || !B) return;
    const mid = (A.x + B.x)/2;
    A.x = mid - 120;
    B.x = mid + 120;
    // Keep the same Y position as the original node, don't force to generation line
    const originalY = A.y; // Assume A is the original node
    A.y = originalY;
    B.y = originalY;
  }

  function findPartnerPair(nodeId) {
    return model.partners.find(p => p.includes(nodeId)) || null;
  }

  // reorganize children of a parent to be evenly spaced
  function reorganizeChildren(parentId) {
    const parent = model.nodes[parentId];
    if(!parent) return;
    
    // Find all children of this parent
    const childIds = Array.from(new Set(model.links.filter(link => link[0] === parentId).map(l => l[1])));
    const children = childIds.map(id => model.nodes[id]).filter(child => child && child.gen === parent.gen + 1);
    
    if(children.length === 0) return;
    
    // Calculate centered spacing for children
    const spacing = 140;
    const totalWidth = (children.length - 1) * spacing;
    const startX = parent.x - (totalWidth / 2);
    const childY = genY[parent.gen + 1] || genY[genY.length - 1];
    
    // Reposition all children
    children.forEach((child, index) => {
      child.x = startX + (index * spacing);
      child.y = childY;
      renderNode(child);
    });
    
    scheduleDrawLines();
    saveModel();
  }

  // reorganize children for partner pair
  function reorganizeChildrenForPair(p1Id, p2Id) {
    const p1 = model.nodes[p1Id];
    const p2 = model.nodes[p2Id];
    if(!p1 || !p2) return;
    
    const mid = (p1.x + p2.x) / 2;
    const childGenNumber = p1.gen + 1;
    const childGen = GEN_TO_DEFAULT_ROLE[childGenNumber] || 'Son';
    
    // Find all children of either parent
    const childIds = Array.from(new Set(model.links.filter(link => (link[0] === p1Id || link[0] === p2Id)).map(l => l[1])));
    const children = childIds.map(id => model.nodes[id]).filter(child => child && child.gen === childGen);
    
    if(children.length === 0) return;
    
    // Calculate centered spacing for children
    const spacing = 140;
    const totalWidth = (children.length - 1) * spacing;
    const startX = mid - (totalWidth / 2);
    const childY = genY[childGenNumber] || genY[genY.length - 1];
    
    // Reposition all children
    children.forEach((child, index) => {
      child.x = startX + (index * spacing);
      child.y = childY;
      renderNode(child);
    });
    
    scheduleDrawLines();
    saveModel();
  }




  // --- selection / inspector ---

  function selectNode(id) {
    selectedId = id;
    document.querySelectorAll('.person').forEach(el => el.classList.toggle('selected', el.id === id));
    const n = model.nodes[id];
    if(!n) return;
    inspector.classList.remove('hidden');
    applyFamilyFocus();

    if(readOnlyMode){
      refreshInspectorExtras();
      showReadOnlyView(n);
    } else {
      showEditView(n);
    }
  }

  function showReadOnlyView(n) {
    const insName = byId('ins-name'); 
    if(insName) insName.textContent = n.name || 'Unnamed';
    
    // Calculate relationships
    const parents = getParentsFor(n.id, false);
    const children = model.links.filter(l => l[0] === n.id).map(l => l[1]);
    const partners = model.partners.filter(p => p.includes(n.id)).length;
    
    // Create read-only HTML content
    const readOnlyHTML = `
      <div style="padding: 15px;">
        <div style="margin-bottom: 15px;">
          <strong>Name:</strong> ${escapeHtml(n.name || 'Unnamed')}
        </div>
        <div style="margin-bottom: 15px;">
          <strong>Generation:</strong> ${escapeHtml(n.gen)} (${escapeHtml(n.role || 'Unknown Role')})
        </div>
        <div style="margin-bottom: 15px;">
          <strong>Gender:</strong> ${escapeHtml(n.gender || 'Not specified')}
        </div>
        ${n.pack ? `<div style="margin-bottom: 15px;"><strong>Pack/Faction:</strong> ${escapeHtml(n.pack)}</div>` : ''}
        ${n.litter ? `<div style="margin-bottom: 15px;"><strong>Litter:</strong> ${escapeHtml(n.litter)}</div>` : ''}
        ${n.birthDate ? `<div style="margin-bottom: 15px;"><strong>Birth Date:</strong> ${escapeHtml(n.birthDate)}</div>` : ''}
        ${n.deathDate ? `<div style="margin-bottom: 15px;"><strong>Death Date:</strong> ${escapeHtml(n.deathDate)}</div>` : ''}
        <div style="margin-bottom: 15px;">
          <strong>Status:</strong> ${n.passed ? 'Passed Away' : (n.former ? 'Former Member' : 'Active')}
        </div>
        <div style="margin-bottom: 15px;">
          <strong>Relationships:</strong>
          <div style="margin-left: 10px; margin-top: 5px;">
            <div>• ${parents.length} Parent${parents.length !== 1 ? 's' : ''}</div>
            <div>• ${partners} Partner${partners !== 1 ? 's' : ''}</div>
            <div>• ${children.length} Child${children.length !== 1 ? 'ren' : ''}</div>
          </div>
        </div>
        ${n.bio ? `<div style="margin-bottom: 15px;"><strong>Bio:</strong><br>${escapeHtml(n.bio)}</div>` : ''}
        ${n.notes ? `<div style="margin-bottom: 15px;"><strong>Notes:</strong><br>${escapeHtml(n.notes)}</div>` : ''}
        ${n.profileLink ? `<div style="margin-bottom: 15px;"><strong>Profile:</strong> ${safeProfileUrl(n.profileLink) ? `<a href="${escapeHtml(safeProfileUrl(n.profileLink))}" target="_blank" rel="noopener noreferrer">${escapeHtml(n.profileLink)}</a>` : escapeHtml(n.profileLink)}</div>` : ''}
      </div>
    `;
    
    // Replace inspector content with read-only view
    const inspectorElement = document.getElementById('inspector');
    if(inspectorElement){
      // Hide the tabs and panels, show read-only content
      const tabs = inspectorElement.querySelector('.tabs');
      const panels = inspectorElement.querySelectorAll('.panel');
      if(tabs) tabs.style.display = 'none';
      panels.forEach(panel => panel.style.display = 'none');
      
      // Add or update read-only content
      let readOnlyDiv = inspectorElement.querySelector('.readonly-view');
      if(!readOnlyDiv){
        readOnlyDiv = document.createElement('div');
        readOnlyDiv.className = 'readonly-view';
        inspectorElement.appendChild(readOnlyDiv);
      }
      readOnlyDiv.innerHTML = readOnlyHTML;
      readOnlyDiv.style.display = 'block';
    }
  }

  function showEditView(n) {
    const insName = byId('ins-name'); if(insName) insName.textContent = n.name || 'Unnamed';
    if(inpName) inpName.value = n.name || '';
    if(inpBio)  inpBio.value = n.bio || '';
    if(inpImg)  inpImg.value = n.img || '';
    refreshPicturePreview();
    if(inpGen)  inpGen.value = n.role || getDefaultRoleForGen(n.gen);
    if(inpGenNumber) inpGenNumber.value = n.gen;
    if(document.getElementById('inp-shape')) document.getElementById('inp-shape').value = n.shape || 'default';
    if(inpGender) inpGender.value = n.gender || 'other';
    if(inpPack) inpPack.value = n.pack || '';
    if(inpLitter) inpLitter.value = n.litter || '';
    // Birth date picker → auto-show WolfPlay season
    if(inpBirthCycle){
      inpBirthCycle.value = n.birthDate || '';
    }
    if(inpBirth) inpBirth.value = n.birthDate || '';
    if(inpDeath) inpDeath.value = n.deathDate || '';
    // Show the WolfPlay season for the stored birth date
    const bsd = document.getElementById('birth-season-display');
    if(bsd){
      if(n.birthDate){
        const d = new Date(n.birthDate + 'T00:00:00');
        const step = dateToSeasonStep(d);
        bsd.textContent = '🐾 Born in: ' + seasonStepToName(step);
      } else {
        bsd.textContent = '';
      }
    }
    if(inpColor) inpColor.value = n.color || '#4aa3e0';
    if(inpBgColor) inpBgColor.value = n.bgColor || '#ffffff';
    if(inpProfileLink) inpProfileLink.value = n.profileLink || '';
    if(inpRank) inpRank.value = n.rank || '';
    if(inpCoat) inpCoat.value = n.coat || '';
    if(inpSkills) inpSkills.value = n.skills || '';
    if(inpNotes) inpNotes.value = n.notes || '';
    if(inpRarity) inpRarity.value = (n.rarity === undefined || n.rarity === null) ? '' : n.rarity;
    if(inpTalents) inpTalents.value = (n.talents === undefined || n.talents === null) ? '' : n.talents;
    if(inpVitalFlood) inpVitalFlood.value = (n.vitalFlood === undefined || n.vitalFlood === null) ? '' : n.vitalFlood;
    if(inpVitalEarthquake) inpVitalEarthquake.value = (n.vitalEarthquake === undefined || n.vitalEarthquake === null) ? '' : n.vitalEarthquake;
    if(inpVitalHurricane) inpVitalHurricane.value = (n.vitalHurricane === undefined || n.vitalHurricane === null) ? '' : n.vitalHurricane;
    if(inpVitalBlizzard) inpVitalBlizzard.value = (n.vitalBlizzard === undefined || n.vitalBlizzard === null) ? '' : n.vitalBlizzard;
    if(chkPassed) chkPassed.checked = !!n.passed;
    if(chkFormer) chkFormer.checked = !!n.former;

    // Toggle Birth/Death fields
    toggleBirthDeathFields();

    // Update lineage line selector
    const lineageSel = document.getElementById('inp-lineage-line');
    if(lineageSel) lineageSel.value = n.lineageLine || 'auto';

    // Display calculated age (season-based)
    const ageDisplay = byId('age-display');
    if(ageDisplay){
      const hasSeason = typeof n.birthSeasonStep === 'number';
      const age = getNodeAge(n);
      if(age !== null && hasSeason){
        const bornSeasonName = bornText(n) || seasonStepToName(n.birthSeasonStep);
        ageDisplay.textContent = `${n.passed ? 'Died at age' : 'Age'}: ${age} • Born in ${bornSeasonName}`;
      } else if(age !== null){
        ageDisplay.textContent = `Age: ${age} year${age !== 1 ? 's' : ''}`;
      } else {
        ageDisplay.textContent = 'Age: Not set (pick a Birth Season above)';
      }
    }

    // Show tabs and panels, hide read-only view
    const inspectorElement = document.getElementById('inspector');
    if(inspectorElement){
      const tabs = inspectorElement.querySelector('.tabs');
      const panels = inspectorElement.querySelectorAll('.panel');
      if(tabs) tabs.style.display = 'flex';
      // Clear any inline display styles so CSS-controlled `.active` can show panels
      panels.forEach(panel => panel.style.display = '');
      let activePanel = inspectorElement.querySelector('.panel.active');
      if(!activePanel){
        // Set first panel as active if none is active
        const firstTab = tabs.querySelector('.tab');
        if(firstTab){
          firstTab.classList.add('active');
          const panelId = firstTab.dataset.tab;
          if(panelId){
            activePanel = document.getElementById(panelId);
            if(activePanel) activePanel.classList.add('active');
          }
        }
      }
      if(activePanel) activePanel.style.display = '';

      const readOnlyDiv = inspectorElement.querySelector('.readonly-view');
      if(readOnlyDiv) readOnlyDiv.style.display = 'none';
    }

    // bind delete
    if(btnDeletePerson) btnDeletePerson.onclick = () => { customConfirm('Delete this wolf?', () => deleteNode(n.id)); };
    refreshInspectorExtras();
  }

  function deselect() {
    selectedId = null;
    document.querySelectorAll('.person').forEach(el => el.classList.remove('selected'));
    if(inspector) inspector.classList.add('hidden');
    applyFamilyFocus();
  }

  // Multi-select helpers for explicit sibling grouping
  // Keeps the "Hold Ctrl/Cmd..." hint in the topbar in sync with what's
  // actually selected, so it reads e.g. "3 selected — press Enter to group"
  // instead of leaving you to count colored outlines on the canvas yourself.
  function updateMultiSelectHint(){
    const hintEl = document.getElementById('multi-hint');
    const n = multiSelection.size;
    if(hintEl){
      if(n === 0){
        hintEl.textContent = 'Hold Ctrl/Cmd (or enable Multi-Select) and click to multi-select → press Enter or click Create';
      } else {
        hintEl.textContent = `${n} selected — press Enter or click "Create Sibling Group" (Esc to clear)`;
      }
    }
    // Grey these out until there's actually something for them to act on,
    // rather than letting you click them and get an alert explaining why
    // nothing happened.
    if(btnCreateSiblingGroup) btnCreateSiblingGroup.disabled = n < 2;
    if(btnClearSiblingGroup) btnClearSiblingGroup.disabled = n === 0;
    renderPickTray();
  }

  // The wolf already open counts as the first pick
  function pickWolf(id){
    if(!multiSelection.size && selectedId && selectedId !== id && model.nodes[selectedId]) toggleMultiSelection(selectedId);
    if(selectedId) deselect();
    toggleMultiSelection(id);
  }

  function setMultiMode(on){
    multiSelectMode = on;
    if(btnToggleMultiSelect){
      btnToggleMultiSelect.classList.toggle('active', on);
      btnToggleMultiSelect.textContent = on ? '✔ Picking' : '☐ Pick wolves';
    }
    if(!on) clearMultiSelection();
    else if(selectedId && model.nodes[selectedId]){
      if(!multiSelection.has(selectedId)) toggleMultiSelection(selectedId);
      deselect();
    }
    updateMultiSelectHint();
  }

  // A bar at the bottom showing who is picked and what can be done with them
  function renderPickTray(){
    let tray = document.getElementById('pick-tray');
    if(!tray){
      tray = document.createElement('div');
      tray.id = 'pick-tray';
      document.body.appendChild(tray);
    }
    const ids = [...multiSelection].filter(i => model.nodes[i]);
    tray.classList.toggle('open', multiSelectMode || ids.length > 0);
    tray.replaceChildren();
    if(!multiSelectMode && !ids.length) return;

    const make = (tag, className, text) => {
      const el = document.createElement(tag);
      el.className = className;
      if(text) el.textContent = text;
      return el;
    };
    const button = (text, run, className) => {
      const el = make('button', className || '', text);
      el.type = 'button';
      el.addEventListener('click', e => { e.stopPropagation(); run(); });
      return el;
    };
    const say = ids.length === 0 ? 'Click wolves on the tree to pick them'
      : ids.length === 1 ? '1 picked. Click another wolf, or add:'
      : ids.length > COMPARE_MAX ? ids.length + ' picked (compare works with up to ' + COMPARE_MAX + ')'
      : ids.length + ' picked';
    const chips = make('div', 'pick-chips');
    ids.forEach(i => {
      const w = model.nodes[i];
      const chip = button('', () => toggleMultiSelection(i), 'pick-chip');
      chip.title = 'Remove from picked';
      chip.append(wolfThumb(w), document.createTextNode((w.name || 'Unnamed') + '  ✕'));
      chips.appendChild(chip);
    });
    const actions = make('div', 'pick-actions');
    if(ids.length === 1){
      const only = ids[0];
      const mates = model.partners.filter(p => p.includes(only)).map(p => p[0] === only ? p[1] : p[0]);
      const siblings = getSiblings(only);
      const add = more => more.filter(i => model.nodes[i] && !multiSelection.has(i)).slice(0, COMPARE_MAX - 1).forEach(toggleMultiSelection);
      if(mates.length) actions.append(button('+ Mate', () => add(mates)));
      if(siblings.length) actions.append(button('+ Siblings', () => add(siblings)));
    }
    if(ids.length >= 2 && ids.length <= COMPARE_MAX) actions.append(button('⚖ Compare', () => openComparePanel([...multiSelection]), 'primary'));
    if(ids.length === 2 && !readOnlyMode){
      if(!model.partners.some(p => p.includes(ids[0]) && p.includes(ids[1])))
        actions.append(button('💕 Make mates', () => document.getElementById('btn-link-partners').click()));
      if(!model.links.some(l => l[0] === ids[0] && l[1] === ids[1])){
        const first = model.nodes[ids[0]].name || 'First';
        actions.append(button('👶 ' + first + ' is the parent', () => document.getElementById('btn-link-relatives').click()));
      }
    }
    if(ids.length >= 2 && !readOnlyMode) actions.append(button('👫 Make siblings', applySiblingGroupFromSelection));
    if(!readOnlyMode && ids.some(i => model.nodes[i].siblingGroup))
      actions.append(button('Clear sibling group', () => customConfirm('Clear the sibling group from the picked wolves?', () => clearSiblingGroupFromSelection())));
    if(ids.length && !readOnlyMode){
      actions.append(button(ids.length === 1 ? '🗑 Delete' : '🗑 Delete ' + ids.length + ' wolves', () => {
        const names = ids.map(i => model.nodes[i].name || 'Unnamed');
        const list = names.slice(0, 8).join(', ') + (names.length > 8 ? ' and ' + (names.length - 8) + ' more' : '');
        customConfirm('Delete ' + (ids.length === 1 ? 'this wolf' : 'these ' + ids.length + ' wolves') + '? ' + list + '. You can bring them back with Undo.', () => deleteNodes(ids));
      }, 'danger'));
    }
    if(ids.length && window.wpRankAdd) actions.append(button('🎖 Rank Helper', () => window.wpRankAdd([...multiSelection])));
    actions.append(button('Done', () => setMultiMode(false)));
    tray.append(make('span', 'pick-say', say), chips, actions);
  }

  function toggleMultiSelection(id) {
    if(!id) return;
    if(multiSelection.has(id)){
      multiSelection.delete(id);
      const el = document.getElementById(id); if(el) el.classList.remove('multi-selected');
    } else {
      multiSelection.add(id);
      const el = document.getElementById(id); if(el) el.classList.add('multi-selected');
    }
    updateMultiSelectHint();
  }

  function clearMultiSelection() {
    if(multiSelection.size === 0) return;
    Array.from(multiSelection).forEach(id => { const el = document.getElementById(id); if(el) el.classList.remove('multi-selected'); });
    multiSelection.clear();
    updateMultiSelectHint();
  }

  function clearCompareSelection() {
    compareSelection[0] = null;
    compareSelection[1] = null;
    Object.values(model.nodes).forEach(renderNode);
  }

  // Create an explicit siblingGroup from current multiSelection
  function createSiblingGroup() {
    if(multiSelection.size < 2) return;
    const members = Array.from(multiSelection).map(id => model.nodes[id]).filter(Boolean);
    // assign siblingGroup only to those on the same generation
    const gens = new Set(members.map(m => m.gen));
    if(gens.size > 1){
      customAlert('Selected nodes are in different generations. Select nodes in the same generation to form siblings.');
      return;
    }
    const groupId = 'sg' + Date.now().toString(36);
    const defaultName = 'Siblings ' + new Date().toISOString().slice(0,10);
    customPrompt('Name this sibling group (optional):', defaultName, (entered) => {
      const name = entered || defaultName;
      model.siblingGroups = model.siblingGroups || {};
      model.siblingGroups[groupId] = { name };
      members.forEach(m => { m.siblingGroup = groupId; renderNode(m); });
      saveModel();
      drawLines();
      renderSiblingGroupsPanel();
      clearMultiSelection();
    });
  }

  // Adapter used by UI buttons / keyboard to apply the current multiSelection
  function applySiblingGroupFromSelection(){
    if(multiSelection.size < 2){ customAlert('Select two or more nodes (Ctrl/Cmd+click) to create a sibling group.'); return; }
    createSiblingGroup();
  }

  // Clear siblingGroup from multiSelection
  function clearSiblingGroupFromSelection() {
    if(multiSelection.size === 0) { customAlert('No multi-selected nodes to clear.'); return; }
    Array.from(multiSelection).forEach(id => {
      const node = model.nodes[id];
      if(node && node.siblingGroup) delete node.siblingGroup;
      if(node) renderNode(node);
    });
    cleanupSiblingGroups();
    saveModel(); scheduleDrawLines(); clearMultiSelection(); renderSiblingGroupsPanel();
  }

  // Clear sibling group for a node (clears the entire group)
  function clearSiblingGroupForNode(id) {
    const node = model.nodes[id];
    if(!node || !node.siblingGroup){ customAlert('This node is not in a sibling group.'); return; }
    const gid = node.siblingGroup;
    Object.values(model.nodes).forEach(n => { if(n.siblingGroup === gid){ delete n.siblingGroup; renderNode(n); } });
    // remove metadata for this group
    if(model.siblingGroups && model.siblingGroups[gid]) delete model.siblingGroups[gid];
    cleanupSiblingGroups();
    saveModel(); scheduleDrawLines(); renderSiblingGroupsPanel();
  }

  // Remove any sibling group entries that have no members
  function cleanupSiblingGroups() {
    if(!model.siblingGroups) return;
    Object.keys(model.siblingGroups).forEach(gid => {
      const exists = Object.values(model.nodes).some(n => n.siblingGroup === gid);
      if(!exists) delete model.siblingGroups[gid];
    });
  }

  // Render sibling groups list in inspector
  function renderSiblingGroupsPanel() {
    if(!siblingGroupsPanel) return;
    siblingGroupsPanel.innerHTML = '';
    model.siblingGroups = model.siblingGroups || {};
    const keys = Object.keys(model.siblingGroups);
    if(keys.length === 0){
      const p = document.createElement('div'); p.textContent = 'No sibling groups defined.'; p.style.color='#666'; siblingGroupsPanel.appendChild(p); return;
    }
    keys.forEach(gid => {
      const meta = model.siblingGroups[gid] || {};
      const members = Object.values(model.nodes).filter(n => n.siblingGroup === gid);
      const item = document.createElement('div'); item.className = 'sibling-group-item';
      const left = document.createElement('div'); left.className = 'meta';
      const title = document.createElement('div'); title.textContent = meta.name || gid; title.style.fontWeight = '700';
      const count = document.createElement('div'); count.className = 'count'; count.textContent = `${members.length} member${members.length!==1?'s':''}`;
      left.appendChild(title); left.appendChild(count);
      const right = document.createElement('div'); right.style.display='flex'; right.style.gap='6px';
      const btnSel = document.createElement('button'); btnSel.textContent = 'Select';
      btnSel.addEventListener('click', ()=>{
        clearMultiSelection();
        members.forEach(m=>{ multiSelection.add(m.id); const el=document.getElementById(m.id); if(el) el.classList.add('multi-selected'); });
        updateMultiSelectHint();
      });
      const btnRename = document.createElement('button'); btnRename.textContent = 'Rename';
      btnRename.addEventListener('click', ()=>{
        customPrompt('Rename group:', meta.name || gid, (v) => {
          if(v !== null){ model.siblingGroups[gid].name = v; saveModel(); renderSiblingGroupsPanel(); }
        });
      });
      const btnDel = document.createElement('button'); btnDel.textContent = 'Delete'; btnDel.className = 'danger';
      btnDel.addEventListener('click', ()=>{
        customConfirm('Delete sibling group and unassign members?', () => {
          members.forEach(m=>{ if(m.siblingGroup === gid) delete m.siblingGroup; renderNode(m); });
          delete model.siblingGroups[gid]; saveModel(); scheduleDrawLines(); renderSiblingGroupsPanel();
        });
      });
      right.appendChild(btnSel); right.appendChild(btnRename); right.appendChild(btnDel);
      item.appendChild(left); item.appendChild(right);
      siblingGroupsPanel.appendChild(item);
    });
  }

  function updateSelectedFromInspector() {
    if(!selectedId) return;
    const n = model.nodes[selectedId];
    if(!n) return;
    if(inpName) n.name = inpName.value;
    if(inpBio) n.bio = inpBio.value;
    if(inpImg) n.img = inpImg.value;
    if(inpGen) {
      const newRole = inpGen.value;
      if(newRole !== n.role) {
        // Validate role against existing relationships
        if(validateRoleForNode(selectedId, newRole)) {
          n.role = newRole;
        } else {
          customAlert(`Invalid role assignment: ${newRole} conflicts with existing relationships.`);
          inpGen.value = n.role; // Reset to current value
        }
      }
    }
    if(inpGenNumber && inpGenNumber.value !== '') {
      const newGen = parseInt(inpGenNumber.value, 10);
      if(!isNaN(newGen) && newGen >= 0) {
        n.gen = newGen;
      }
    }
    if(inpGender) n.gender = inpGender.value || n.gender;
    if(inpPack) n.pack = inpPack.value || '';
    if(inpLitter) n.litter = inpLitter.value || '';
    // Birth date picker: save date string and compute birthSeasonStep automatically
    const birthDateVal = inpBirth ? inpBirth.value : (inpBirthCycle ? inpBirthCycle.value : '');
    if((birthDateVal || '') !== (n.birthDate || '')){ delete n.gameAge; delete n.gameAgeStep; delete n.gameAgeDate; delete n.deathAge; }
    n.birthDate = birthDateVal || '';
    if(inpBirthCycle) inpBirthCycle.value = n.birthDate;
    if(n.birthDate){
      const d = new Date(n.birthDate + 'T00:00:00');
      if(!isNaN(d)){
        n.birthSeasonStep = dateToSeasonStep(d);
        // Update the season display label live
        const bsd = document.getElementById('birth-season-display');
        if(bsd) bsd.textContent = '🐾 Born in: ' + seasonStepToName(n.birthSeasonStep);
      }
    } else {
      delete n.birthSeasonStep;
      const bsd = document.getElementById('birth-season-display');
      if(bsd) bsd.textContent = '';
    }
    if(inpDeath) n.deathDate = inpDeath.value || '';
    if(n.deathDate && chkPassed && !chkPassed.checked && document.activeElement === inpDeath) chkPassed.checked = true;
    if(inpColor) n.color = inpColor.value || '#4aa3e0';
    if(inpBgColor) n.bgColor = inpBgColor.value || '#ffffff';
    if(inpProfileLink) n.profileLink = inpProfileLink.value || '';
    const selShape = document.getElementById('inp-shape');
    if(selShape) n.shape = selShape.value || 'default';
    if(inpRank) n.rank = inpRank.value || '';
    if(inpCoat) n.coat = inpCoat.value || '';
    if(inpSkills) n.skills = inpSkills.value || '';
    if(inpNotes) n.notes = inpNotes.value || '';
    if(inpRarity) n.rarity = inpRarity.value === '' ? undefined : parseFloat(inpRarity.value);
    if(inpTalents) n.talents = inpTalents.value === '' ? undefined : parseFloat(inpTalents.value);
    if(inpVitalFlood) n.vitalFlood = inpVitalFlood.value === '' ? undefined : parseFloat(inpVitalFlood.value);
    if(inpVitalEarthquake) n.vitalEarthquake = inpVitalEarthquake.value === '' ? undefined : parseFloat(inpVitalEarthquake.value);
    if(inpVitalHurricane) n.vitalHurricane = inpVitalHurricane.value === '' ? undefined : parseFloat(inpVitalHurricane.value);
    if(inpVitalBlizzard) n.vitalBlizzard = inpVitalBlizzard.value === '' ? undefined : parseFloat(inpVitalBlizzard.value);
    if(chkPassed) n.passed = !!chkPassed.checked;
    if(chkFormer) n.former = !!chkFormer.checked;

    // Update lineage line
    const lineageSel = document.getElementById('inp-lineage-line');
    if(lineageSel) n.lineageLine = lineageSel.value || 'auto';

    // Don't force Y position to generation line - preserve manual positioning
    // n.y = genY[n.gen] || n.y;
    renderNode(n);
    renderNodesReferencing(n.id);
    drawLines();
    saveModel();
    const insName = byId('ins-name'); if(insName) insName.textContent = n.name || 'Unnamed';

    // Refresh age display live when birth season changes
    const ageDisplay = byId('age-display');
    if(ageDisplay){
      const hasSeason = typeof n.birthSeasonStep === 'number';
      const age = getNodeAge(n);
      if(age !== null && hasSeason){
        const bornSeasonName = bornText(n) || seasonStepToName(n.birthSeasonStep);
        ageDisplay.textContent = `${n.passed ? 'Died at age' : 'Age'}: ${age} • Born in ${bornSeasonName}`;
      } else if(age !== null){
        ageDisplay.textContent = `Age: ${age} year${age !== 1 ? 's' : ''}`;
      } else {
        ageDisplay.textContent = 'Age: Not set (pick a Birth Season above)';
      }
    }
  }

  // --- dragging ---
  function makeDraggable(el) {
    let dragging = false, offX = 0, offY = 0;
    el.addEventListener('mousedown', e => {
      if(e.button !== 0) return;
      dragging = true;
      offX = e.offsetX; offY = e.offsetY;
      el.style.cursor = 'grabbing';
      e.preventDefault();
    });

    document.addEventListener('mousemove', e => {
      if(!dragging) return;
      const rect = canvas.getBoundingClientRect();
      let nx = (e.clientX - rect.left - offX) / scale;
      let ny = (e.clientY - rect.top - offY) / scale;
      // snapping
      let nearest = 0, minD = Infinity;
      genY.forEach((gy,i)=>{ const d = Math.abs(ny-gy); if(d < minD){ minD = d; nearest = i; }});
      if(minD < 30) ny = genY[nearest];
      // Allow nodes to move freely across the entire expanded canvas
      // No constraints - let them move to edges
      el.style.left = nx + 'px'; el.style.top = ny + 'px';
      if(model.nodes[el.id]){
        model.nodes[el.id].x = nx;
        model.nodes[el.id].y = ny;
        model.nodes[el.id].gen = nearest; // Update generation based on Y position
        // enforce vertical alignment with any explicit siblings
        const siblings = getSiblings(el.id);
        siblings.forEach(sid => {
          const snode = model.nodes[sid];
          if(snode){
            snode.y = ny;
            const sel = document.getElementById(sid);
            if(sel) sel.style.top = ny + 'px';
          }
        });
      }
      drawLines();
    });

    document.addEventListener('mouseup', () => {
      if(dragging){ dragging = false; el.style.cursor = 'grab'; saveModel(); }
    });
  }

  // --- pictures from WolfPlay (staff said fetching pictures is fine) ---
  // This runs on a WolfPlay page, from a favorite the user clicks there. It
  // asks for one picture a second and saves them all into one file.
  async function wolfPictureFetcher(){
    if(!/(^|\.)wolfplaygame\.com$/.test(location.hostname)){ alert('Open any WolfPlay page first, then click this favorite there.'); return; }
    const list = prompt('Paste the wolf list from WolfPackTree (Ctrl+V), then press OK:');
    const ids = [...new Set((list || '').match(/\d{4,}/g) || [])];
    if(!ids.length) return;
    const note = document.createElement('div');
    note.style.cssText = 'position:fixed;top:12px;left:12px;z-index:99999;background:#fff;color:#000;border:3px solid #2e8bd8;border-radius:10px;padding:12px 16px;font:bold 16px sans-serif';
    document.body.appendChild(note);
    const pictures = {};
    let failed = 0;
    for(let i = 0; i < ids.length; i++){
      note.textContent = 'Getting wolf pictures: ' + (i + 1) + ' of ' + ids.length;
      try{
        const reply = await fetch('/genstart.php?decor=Y&id=' + ids[i]);
        const blob = await reply.blob();
        if(!reply.ok || !blob.type.startsWith('image/')) throw new Error('not a picture');
        const picture = await createImageBitmap(blob);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 240;
        canvas.getContext('2d').drawImage(picture, 0, 0, 240, 240);
        pictures[ids[i]] = canvas.toDataURL('image/webp', 0.85);
        failed = 0;
      }catch(e){
        // Several misses in a row: stop rather than keep asking
        if(++failed >= 3) break;
      }
      await new Promise(done => setTimeout(done, 1000));
    }
    const got = Object.keys(pictures).length;
    if(got){
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([JSON.stringify({ type: 'wolfpacktree-pictures', pictures })], { type: 'application/json' }));
      link.download = 'wolf_pictures.json';
      link.click();
    }
    note.textContent = got + ' of ' + ids.length + ' pictures saved to wolf_pictures.json. Click here to close.';
    note.onclick = () => note.remove();
  }

  const wolfNumberOf = n => (String(n.profileLink || '').match(/\d{4,}(?!.*\d)/) || [''])[0];
  const picturesModal = document.getElementById('pictures-modal');
  const picturesResult = document.getElementById('pictures-result');
  const fetcherLink = document.getElementById('pictures-favorite');
  if(fetcherLink){
    fetcherLink.href = 'javascript:' + encodeURIComponent('(' + wolfPictureFetcher.toString() + ')()');
    fetcherLink.addEventListener('click', e => { e.preventDefault(); picturesResult.textContent = 'Drag that button up to your Favorites bar instead of clicking it.'; });
  }
  document.getElementById('get-pictures')?.addEventListener('click', () => { picturesResult.textContent = ''; picturesModal.classList.remove('hidden'); });
  document.getElementById('pictures-close')?.addEventListener('click', () => picturesModal.classList.add('hidden'));
  document.getElementById('pictures-copy')?.addEventListener('click', () => {
    const all = Object.values(model.nodes).filter(wolfNumberOf);
    const without = all.filter(n => !n.img);
    const list = (without.length ? without : all).map(wolfNumberOf).join(' ');
    if(!list){ picturesResult.textContent = 'No wolves here have a WolfPlay ID yet.'; return; }
    const done = () => { picturesResult.textContent = 'Copied the list of ' + list.split(' ').length + ' wolves.'; };
    const byHand = () => { prompt('Copy this list (Ctrl+C):', list); };
    if(navigator.clipboard) navigator.clipboard.writeText(list).then(done, byHand); else byHand();
  });
  const picturesFile = document.getElementById('pictures-file');
  document.getElementById('pictures-import')?.addEventListener('click', () => picturesFile.click());
  picturesFile?.addEventListener('change', async () => {
    const file = picturesFile.files[0];
    picturesFile.value = '';
    if(!file) return;
    if(readOnlyMode){ picturesResult.textContent = 'Switch to Edit Mode first.'; return; }
    let pictures = null;
    try{ const data = JSON.parse(await file.text()); if(data.type === 'wolfpacktree-pictures') pictures = data.pictures; }catch(e){}
    if(!pictures){ picturesResult.textContent = 'That is not a wolf_pictures.json file.'; return; }
    let added = 0;
    Object.values(model.nodes).forEach(n => {
      const picture = pictures[wolfNumberOf(n)];
      if(typeof picture !== 'string' || !/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+\/=]+$/.test(picture)) return;
      n.img = picture;
      added++;
      renderNode(n);
    });
    if(added){
      if(selectedId) selectNode(selectedId);
      drawLines();
      saveModel();
    }
    picturesResult.textContent = 'Added pictures to ' + added + ' wolves.';
  });

  // --- real birth seasons and ages ---
  // WolfPlay's calendar: each season has 3 "months" of one day each, so a
  // wolf year is 12 days and every wolf gets a year older on Spring 1.
  function bornText(n){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(n.birthDate || '')) return '';
    return seasonStepToName(dateToSeasonStep(new Date(n.birthDate + 'T00:00:00')));
  }
  function longDate(iso){
    return new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  const plainWolfName = name => String(name || '').replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const agesFile = document.getElementById('ages-file');
  document.getElementById('import-ages')?.addEventListener('click', () => {
    if(readOnlyMode){ customAlert('Switch to Edit Mode first.'); return; }
    agesFile.click();
  });
  agesFile?.addEventListener('change', async () => {
    const file = agesFile.files[0];
    agesFile.value = '';
    if(!file) return;
    let data = null;
    try{ data = JSON.parse(await file.text()); }catch(e){}
    if(!data || data.type !== 'wolfpacktree-ages' || !data.wolves){ customAlert('That is not a wolf_ages.json file.'); return; }
    const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
    const checkedStep = dateToSeasonStep(new Date((isDate(data.checked) ? data.checked : new Date().toISOString().slice(0, 10)) + 'T00:00:00'));
    const entries = Object.entries(data.wolves);
    let updated = 0, addedWolves = 0, merged = 0, relinked = 0;
    const missed = [];
    const numberOfNode = n => (String(n.profileLink || '').match(/\d{4,}(?!.*\d)/) || [''])[0];
    const nodeFor = number => number ? Object.values(model.nodes).find(n => numberOfNode(n) === number) : null;
    if(data.addMissing){
      const bare = name => plainWolfName(name).replace(/\s*\([^)]*\)$/, '').replace(/^\d+\s+/, '');
      // Name-only cards: give them their number, or fold them into the real card
      Object.values(model.nodes).filter(n => n.placeholder && !numberOfNode(n)).forEach(n => {
        const same = entries.filter(e => bare(e[1].name) === bare(n.name));
        if(same.length !== 1) return;
        const real = nodeFor(same[0][0]);
        if(!real){ n.profileLink = same[0][0]; n.name = same[0][1].name; return; }
        const swap = pair => pair.map(id => id === n.id ? real.id : id);
        const unique = list => list.map(swap).filter((p, i, all) => p[0] !== p[1] && all.findIndex(q => swap(q).join() === p.join()) === i);
        model.links = unique(model.links);
        model.partners = unique(model.partners);
        delete model.nodes[n.id];
        document.getElementById(n.id)?.remove();
        if(selectedId === n.id) selectedId = null;
        merged++;
      });
      entries.forEach(([number, w]) => {
        if(nodeFor(number)) return;
        const id = createNode({ id: 'p' + number, name: w.name, role: 'Member', skipSave: true });
        model.nodes[id].profileLink = number;
        addedWolves++;
      });
    }
    Object.values(model.nodes).forEach(n => {
      const number = numberOfNode(n);
      let match = number ? entries.find(e => e[0] === number) : null;
      // A wolf you only have a name for: match on the name if just one fits
      if(!match && !number){
        const same = entries.filter(e => plainWolfName(e[1].name) === plainWolfName(n.name));
        if(same.length === 1) match = same[0];
      }
      if(!match || !isDate(match[1].born)){ missed.push(n.name || 'Unnamed'); return; }
      const w = match[1];
      if(!number) n.profileLink = match[0];
      if(w.sex === 'male' || w.sex === 'female') n.gender = w.sex;
      n.birthDate = w.born;
      n.birthSeasonStep = dateToSeasonStep(new Date(w.born + 'T00:00:00'));
      if(isDate(w.died)){
        n.passed = true;
        n.deathDate = w.died;
        if(Number.isFinite(w.deathAge)) n.deathAge = w.deathAge;
        delete n.gameAge;
        delete n.gameAgeStep;
      } else if(Number.isFinite(w.age)){
        n.passed = false;
        n.deathDate = '';
        delete n.deathAge;
        n.gameAge = w.age;
        n.gameAgeStep = checkedStep;
      }
      if(Number.isFinite(w.gen) && !/Generation:/i.test(n.notes || '')) n.notes = ('Generation: ' + w.gen + '\n' + (n.notes || '')).trim();
      // Keep 'unknown generation' for a name-only wolf until its number is known
      if(/Generation:/i.test(n.notes || '')) delete n.placeholder;
      updated++;
    });
    // When both parents are known, they replace whatever was linked before
    entries.forEach(([number, w]) => {
      const child = nodeFor(number), sire = nodeFor(w.sire), dam = nodeFor(w.dam);
      if(!child || !sire || !dam) return;
      const now = model.links.filter(l => l[1] === child.id).map(l => l[0]);
      if(now.length !== 2 || !now.includes(sire.id) || !now.includes(dam.id)){
        model.links = model.links.filter(l => l[1] !== child.id);
        model.links.push([sire.id, child.id], [dam.id, child.id]);
        relinked++;
      }
      if(!model.partners.some(p => p.includes(sire.id) && p.includes(dam.id))) model.partners.push([sire.id, dam.id]);
    });
    if(updated){
      recalculateGenerations();
      Object.values(model.nodes).forEach(renderNode);
      if(selectedId) selectNode(selectedId);
      drawLines();
      saveModel();
    }
    if(addedWolves || relinked || merged) autoArrangeTree();
    customAlert('Updated birth dates and ages for ' + updated + ' wolves.'
      + (relinked ? ' Fixed the parents of ' + relinked + '.' : '')
      + (addedWolves ? ' Added ' + addedWolves + ' missing wolves.' : '')
      + (merged ? ' Merged ' + merged + ' duplicate cards.' : '')
      + (missed.length ? '\n\nNot in the file: ' + missed.join(', ') : ''));
  });

  // --- inspector header and clickable family list ---
  const wolfHistory = [];
  let inspectorShown = '';
  function wolfThumb(n){
    const frame = document.createElement('span');
    frame.className = 'wolf-thumb';
    if(n.img){
      const img = document.createElement('img');
      img.src = n.img;
      img.alt = '';
      applyPictureCrop(null, img, n);
      frame.appendChild(img);
    } else {
      frame.textContent = '🐺';
    }
    return frame;
  }
  function relativesOf(id){
    const parentIds = child => model.links.filter(l => l[1] === child).map(l => l[0]);
    const mine = parentIds(id);
    const siblings = [], half = [];
    Object.keys(model.nodes).forEach(other => {
      if(other === id) return;
      const theirs = parentIds(other);
      const shared = theirs.filter(p => mine.includes(p)).length;
      if(!shared) return;
      (shared === 1 && mine.length > 1 && theirs.length > 1 ? half : siblings).push(other);
    });
    const unique = ids => [...new Set(ids)].filter(i => model.nodes[i])
      .sort((a, b) => String(model.nodes[a].name).localeCompare(String(model.nodes[b].name), undefined, { numeric: true }));
    return [
      ['Grandparents', unique(mine.flatMap(parentIds))],
      ['Parents', unique(mine)],
      ['Siblings', unique(siblings)],
      ['Half-siblings', unique(half)],
      ['Mates', unique(model.partners.filter(p => p.includes(id)).map(p => p[0] === id ? p[1] : p[0]))],
      ['Pups', unique(model.links.filter(l => l[0] === id).map(l => l[1]))]
    ];
  }
  function goToWolf(id){
    if(!model.nodes[id]) return;
    selectNode(id);
    centerOnNode(id);
  }
  function refreshInspectorExtras(){
    const list = document.getElementById('ins-relatives');
    const n = model.nodes[selectedId];
    if(!list || !n) return;
    const groups = relativesOf(n.id);
    const facts = [
      'Gen ' + genText(n.id),
      n.gender === 'male' ? '♂ Male' : n.gender === 'female' ? '♀ Female' : '',
      getNodeAge(n) !== null ? (n.passed ? 'Died at ' : 'Age ') + getNodeAge(n) : '',
      n.passed ? 'Passed away' : '',
      bornText(n) ? 'Born ' + bornText(n) : '',
      n.coat || ''
    ].filter(Boolean);
    const line = [...lineOf(n.id)].filter(i => i !== n.id);
    if(line.length){
      const living = line.filter(i => !model.nodes[i].passed && !model.nodes[i].placeholder).length;
      facts.push(living + ' living of ' + line.length + ' descendants');
    }
    // Only rebuild when something shown here has changed
    const about = i => { const w = model.nodes[i]; return [i, w.name, (w.img || '').length, w.picZoom, w.picX, w.picY, w.passed]; };
    const signature = JSON.stringify([about(n.id), facts, n.profileLink, wolfHistory.length, groups.map(g => g[1].map(about))]);
    if(signature === inspectorShown) return;
    inspectorShown = signature;

    document.getElementById('ins-thumb').replaceChildren(wolfThumb(n));
    document.getElementById('ins-chips').replaceChildren(...facts.map(text => {
      const chip = document.createElement('span');
      chip.textContent = text;
      return chip;
    }));
    document.getElementById('ins-wolfplay').disabled = !safeProfileUrl(n.profileLink);
    document.getElementById('ins-back').disabled = !wolfHistory.length;

    list.replaceChildren();
    groups.forEach(([title, ids]) => {
      // Say so when there are none, so it doesn't look like something is missing
      const alwaysShown = title === 'Grandparents' || title === 'Siblings' || title === 'Half-siblings';
      if(!ids.length && !alwaysShown) return;
      const heading = document.createElement('h3');
      heading.className = 'ins-section';
      heading.textContent = title + (ids.length > 1 ? ' (' + ids.length + ')' : '');
      const row = document.createElement('div');
      row.className = 'ins-wolves';
      ids.forEach(other => {
        const w = model.nodes[other];
        const button = document.createElement('button');
        button.type = 'button';
        button.className = w.passed ? 'passed' : '';
        const name = document.createElement('span');
        name.textContent = w.name || 'Unnamed';
        button.append(wolfThumb(w), name);
        button.addEventListener('click', () => { wolfHistory.push(selectedId); goToWolf(other); });
        row.appendChild(button);
      });
      if(!ids.length){
        row.className = 'ins-none';
        row.textContent = 'None in your tree';
      }
      list.append(heading, row);
    });
    if(!groups.some(g => g[1].length)) list.textContent = 'No relatives linked yet.';
  }
  document.getElementById('ins-back')?.addEventListener('click', () => {
    let id = wolfHistory.pop();
    while(id && !model.nodes[id]) id = wolfHistory.pop();
    if(id) goToWolf(id);
  });
  document.getElementById('ins-center')?.addEventListener('click', () => { if(selectedId) centerOnNode(selectedId); });
  document.getElementById('ins-wolfplay')?.addEventListener('click', () => {
    const url = safeProfileUrl(model.nodes[selectedId]?.profileLink);
    if(url) window.open(url, '_blank', 'noopener');
  });
  document.getElementById('ins-close')?.addEventListener('click', () => deselect());

  // --- zoom a wolf's picture in on its face ---
  // picX/picY is the spot clicked (0 to 1), picZoom how close
  function pictureCrop(n){
    const zoom = n.picZoom > 1 ? Math.min(3, n.picZoom) : 1;
    // Where to scale from so that the clicked spot ends up in the middle
    const from = p => zoom === 1 ? 50 : Math.round(Math.max(0, Math.min(1, ((p ?? 0.5) * zoom - 0.5) / (zoom - 1))) * 1000) / 10;
    return { zoom, x: from(n.picX), y: from(n.picY) };
  }
  function applyPictureCrop(el, img, n){
    const c = pictureCrop(n);
    if(img){
      img.style.transformOrigin = c.x + '% ' + c.y + '%';
      img.style.transform = c.zoom === 1 ? '' : 'scale(' + c.zoom + ')';
    }
    if(el){
      el.style.setProperty('--pic-size', c.zoom === 1 ? 'cover' : (c.zoom * 100) + '%');
      el.style.setProperty('--pic-pos', c.x + '% ' + c.y + '%');
    }
  }
  function refreshPicturePreview(){
    const box = document.getElementById('crop-box');
    if(!box) return;
    const n = model.nodes[selectedId];
    box.hidden = !(n && n.img);
    if(box.hidden) return;
    const img = document.getElementById('crop-preview');
    if(img.getAttribute('src') !== n.img) img.setAttribute('src', n.img);
    const mark = document.getElementById('crop-mark');
    mark.hidden = pictureCrop(n).zoom === 1;
    mark.style.left = (n.picX ?? 0.5) * 100 + '%';
    mark.style.top = (n.picY ?? 0.5) * 100 + '%';
    document.getElementById('crop-zoom').value = pictureCrop(n).zoom;
  }
  function setPictureCrop(changes){
    const n = model.nodes[selectedId];
    if(!n || !n.img || readOnlyMode) return;
    Object.assign(n, changes);
    renderNode(n);
    saveModel();
    refreshPicturePreview();
  }
  document.getElementById('crop-preview')?.addEventListener('click', e => {
    const r = e.target.getBoundingClientRect();
    const n = model.nodes[selectedId];
    if(!n) return;
    setPictureCrop({
      picX: (e.clientX - r.left) / r.width,
      picY: (e.clientY - r.top) / r.height,
      picZoom: n.picZoom > 1 ? n.picZoom : 2
    });
  });
  document.getElementById('crop-zoom')?.addEventListener('input', e => setPictureCrop({ picZoom: parseFloat(e.target.value) }));
  document.getElementById('crop-reset')?.addEventListener('click', () => setPictureCrop({ picZoom: 1, picX: 0.5, picY: 0.5 }));

  // --- wolf pictures: paste or choose one, stored small inside the tree ---
  function setWolfPicture(id, file){
    const n = model.nodes[id];
    if(!n || !file) return;
    if(readOnlyMode){ showToast('Switch to Edit Mode to add pictures', '🔒'); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const shrink = Math.min(1, 240 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * shrink));
      c.height = Math.max(1, Math.round(img.height * shrink));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      n.img = c.toDataURL('image/webp', 0.85);
      n.picZoom = 1;
      if(selectedId === id && inpImg) inpImg.value = n.img;
      renderNode(n);
      refreshPicturePreview();
      drawLines();
      saveModel();
      showToast('Picture added to ' + (n.name || 'wolf'), '🖼️');
    };
    img.onerror = () => { URL.revokeObjectURL(url); customAlert('That file could not be read as a picture.'); };
    img.src = url;
  }
  document.addEventListener('paste', e => {
    const data = e.clipboardData;
    if(!data) return;
    const item = Array.from(data.items || []).find(i => i.type.startsWith('image/'));
    if(!item) return;
    // Leave ordinary text pasting alone
    if(e.target.closest && e.target.closest('input, textarea') && data.getData('text')) return;
    e.preventDefault();
    if(!selectedId){ showToast('Click a wolf first, then paste its picture', '🖼️'); return; }
    setWolfPicture(selectedId, item.getAsFile());
  });
  const pictureFile = document.getElementById('picture-file');
  document.getElementById('choose-picture')?.addEventListener('click', () => {
    if(!selectedId){ customAlert('Click a wolf first.'); return; }
    pictureFile.click();
  });
  pictureFile?.addEventListener('change', () => {
    if(selectedId) setWolfPicture(selectedId, pictureFile.files[0]);
    pictureFile.value = '';
  });
  document.getElementById('remove-picture')?.addEventListener('click', () => {
    const n = model.nodes[selectedId];
    if(!n || !n.img || readOnlyMode) return;
    n.img = '';
    if(inpImg) inpImg.value = '';
    renderNode(n);
    refreshPicturePreview();
    drawLines();
    saveModel();
  });

  // --- inspector bindings (include gender, background color, and profile link) ---
  ['inp-name','inp-bio','inp-img','inp-gen','inp-gen-number','inp-gender','inp-pack','inp-birth','inp-birth-cycle','inp-death','inp-color','inp-bg-color','inp-rank','inp-coat','inp-skills','inp-notes','inp-rarity','inp-talents','inp-vital-flood','inp-vital-earthquake','inp-vital-hurricane','inp-vital-blizzard','inp-profile-link','status-passed','status-former'].forEach(id=>{
    const el = document.getElementById(id);
    if(!el) return;
    el.addEventListener('input', updateSelectedFromInspector);
    el.addEventListener('change', updateSelectedFromInspector);
  });

  // Toggle Birth/Death fields based on "Passed" status
  function toggleBirthDeathFields() {
    const isPassed = chkPassed?.checked || false;

    // Hide/show Birth field and its label
    if(inpBirth){
      inpBirth.style.display = 'block'; // birth date always editable
      const birthLabel = inpBirth.previousElementSibling;
      if(birthLabel) birthLabel.style.display = 'block';
    }

    // Hide/show Death field and its label
    if(inpDeath){
      inpDeath.style.display = isPassed ? 'block' : 'none';
      const deathLabel = inpDeath.previousElementSibling;
      if(deathLabel) deathLabel.style.display = isPassed ? 'block' : 'none';
    }
  }

  // Listen to Passed checkbox changes
  if(chkPassed){
    chkPassed.addEventListener('change', ()=>{
      toggleBirthDeathFields();
      updateSelectedFromInspector();
      if(selectedId) {
        // Refresh the selected node and all its partners
        const selectedNode = model.nodes[selectedId];
        renderNode(selectedNode);
        const partnerPairs = model.partners.filter(p => p.includes(selectedId));
        partnerPairs.forEach(pair => {
          const partnerId = pair[0] === selectedId ? pair[1] : pair[0];
          renderNode(model.nodes[partnerId]);
        });
        showEditView(selectedNode); // Refresh inspector display
      }
      Object.values(model.nodes).forEach(renderNode); // Refresh all nodes on canvas
      drawLines(); // Refresh partner lines
    });
  }

  // --- Slots modal wiring ---
  (function(){
    const modal   = document.getElementById('slots-modal');
    const overlay = document.getElementById('slots-modal-overlay');
    const closeX  = document.getElementById('slots-modal-close');
    const openBtn = document.getElementById('btn-open-slots');
    function open(){ if(modal){ renderSlotCards(); updateSlotDisplay(); modal.classList.remove('hidden'); } }
    function close(){ closeSlotsModal(); }
    if(openBtn)  openBtn.addEventListener('click',  open);
    if(overlay)  overlay.addEventListener('click',  close);
    if(closeX)   closeX.addEventListener('click',   close);
  })();

  // Open WolfPlay profile button
  if(btnOpenProfile){
    btnOpenProfile.addEventListener('click', ()=>{
      if(!selectedId) return;
      const n = model.nodes[selectedId];
      if(!n || !n.profileLink) return;
      const link = n.profileLink;
      // If it's just a wolf ID (number), construct the URL; otherwise assume it's a full URL
      const url = safeProfileUrl(link);
      if(!url){ customAlert('That profile link is not a web address or wolf ID, so it was not opened.'); return; }
      window.open(url, '_blank', 'noopener,noreferrer');
    });
  }

  // toggles for generation labels and sibling lines
  if(chkToggleGen){
    chkToggleGen.checked = showGenLabels;
    chkToggleGen.addEventListener('change', ()=>{
      showGenLabels = !!chkToggleGen.checked;
      Object.values(model.nodes).forEach(renderNode);
      drawLines();
      saveSettings();
    });
  }
  const wireViewToggle = (id, apply) => {
    const box = document.getElementById(id);
    if(box) box.addEventListener('change', () => { apply(box.checked); saveSettings(); });
  };
  wireViewToggle('toggle-extended-lines', on => { showExtendedLines = on; drawLines(); });
  wireViewToggle('toggle-family-names', on => { showFamilyNames = on; svg.classList.toggle('no-family-names', !on); });
  wireViewToggle('toggle-big-names', on => { showBigNames = on; applyTransform(); });
  wireViewToggle('toggle-long-lines', on => { showLongLines = on; svg.classList.toggle('show-long', on); });
  { const lb = document.getElementById('toggle-long-lines'); if(lb) lb.checked = true; svg.classList.add('show-long'); } // long lines show by default
  if(chkToggleSibling){
    chkToggleSibling.checked = showSiblingLines;
    chkToggleSibling.addEventListener('change', ()=>{
      showSiblingLines = !!chkToggleSibling.checked;
      drawLines();
      saveSettings();
    });
  }
  if(chkToggleLineage){
    chkToggleLineage.checked = showLineageLines;
    chkToggleLineage.addEventListener('change', ()=>{
      showLineageLines = !!chkToggleLineage.checked;
      // Re-render all nodes to update colors
      Object.values(model.nodes).forEach(renderNode);
      drawLines();
      saveSettings();
    });
  }

  // legend toggle and controls
  if(btnToggleLegend){
    btnToggleLegend.addEventListener('click', toggleLegend);
  }
  if(btnToggleReadonly){
    btnToggleReadonly.addEventListener('click', toggleReadonlyMode);
  }

  // family tree slots management
  if(btnCreateSlot){
    btnCreateSlot.addEventListener('click', () => {
      createNewSlot((newSlotId) => {
        if(newSlotId) switchToSlot(newSlotId);
      });
    });
  }

  if(btnSwitchSlot){
    btnSwitchSlot.addEventListener('click', () => {
      if(slotSelector && slotSelector.value){
        switchToSlot(slotSelector.value);
      }
    });
  }

  if(btnDeleteSlot){
    btnDeleteSlot.addEventListener('click', () => {
      if(slotSelector && slotSelector.value){
        deleteSlot(slotSelector.value, () => {});
      }
    });
  }

  if(slotSelector){
    slotSelector.addEventListener('change', (e) => {
      if(e.target.value){
        switchToSlot(e.target.value);
      }
    });
  }

  // Initialize legend dragging functionality
  initLegendDragging();
  // global shape selector
  if(globalShapeSel){
    globalShapeSel.value = globalShape;
    globalShapeSel.addEventListener('change', ()=>{
      globalShape = globalShapeSel.value || 'circle';
      Object.values(model.nodes).forEach(renderNode);
      drawLines();
      saveModel();
      saveSettings();
    });
  }
  // node size slider: wire to CSS variable and live-update nodes
  if(nodeSizeSlider){
    // initialize from slider if present
    nodeSize = parseInt(nodeSizeSlider.value) || nodeSize;
    document.documentElement.style.setProperty('--node-size', nodeSize + 'px');
    if(nodeSizeDisplay) nodeSizeDisplay.textContent = nodeSize + 'px';
    nodeSizeSlider.addEventListener('input', (e)=>{
      const v = e.target.value;
      document.documentElement.style.setProperty('--node-size', v + 'px');
      if(nodeSizeDisplay) nodeSizeDisplay.textContent = v + 'px';
      nodeSize = parseInt(v);
      // re-render nodes so label/layout and image shapes update smoothly
      Object.values(model.nodes).forEach(renderNode);
      drawLines();
      saveSettings();
    });
  }
  // search box
  if(searchBox){
    searchBox.addEventListener('input', ()=>{ filterNodes(searchBox.value || ''); });
  }
  if(clearSearch){
    clearSearch.addEventListener('click', ()=>{ if(searchBox) searchBox.value=''; filterNodes(''); });
  }
  // export buttons
  if(btnExportSVG) btnExportSVG.addEventListener('click', exportSVG);
  if(btnExportPNG) btnExportPNG.addEventListener('click', exportPNG);

  function endSearch(){
    if(!searchBox || !searchBox.value) return;
    searchBox.value = '';
    filterNodes('');
  }
  if(searchBox) searchBox.addEventListener('keydown', e => { if(e.key === 'Escape') endSearch(); });

  // Search by name or pack: matches stay bright and the view jumps to the first
  function filterNodes(query) {
    const q = (query || '').trim().toLowerCase();
    let first = null;
    Object.values(model.nodes).forEach(n=>{
      const el = document.getElementById(n.id);
      if(!el) return;
      const hit = !!q && ((n.name || '').toLowerCase().includes(q) || (n.pack || '').toLowerCase().includes(q));
      el.classList.toggle('search-dim', !!q && !hit);
      el.classList.toggle('search-hit', hit);
      if(hit && !first) first = el;
    });
    if(first){
      const view = canvasWrap.getBoundingClientRect();
      panX = view.width / 2 - (first.offsetLeft + first.offsetWidth / 2) * scale;
      panY = view.height / 2 - (first.offsetTop + first.offsetHeight / 2) * scale;
      applyTransform();
    }
  }

  // Builds a picture of the whole tree: the lines as drawn on screen plus a
  // card for every wolf. Used by both Export SVG and Export PNG.
  function buildExportSvg(forPng) {
    drawLines();
    const NS = 'http://www.w3.org/2000/svg';
    const make = (tag, attrs, text) => {
      const el = document.createElementNS(NS, tag);
      Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
      if(text !== undefined) el.textContent = text;
      return el;
    };
    const cards = Object.values(model.nodes).map(n => ({ n, el: document.getElementById(n.id) })).filter(c => c.el);
    if(!cards.length) return null;
    const minX = Math.min(...cards.map(c => c.el.offsetLeft)) - 40;
    const minY = Math.min(...cards.map(c => c.el.offsetTop)) - 40;
    const width = Math.max(...cards.map(c => c.el.offsetLeft + c.el.offsetWidth)) + 40 - minX;
    const height = Math.max(...cards.map(c => c.el.offsetTop + c.el.offsetHeight)) + 40 - minY;
    const out = make('svg', { xmlns: NS, width, height, viewBox: `${minX} ${minY} ${width} ${height}`, 'font-family': 'Arial, sans-serif' });
    out.appendChild(make('rect', { x: minX, y: minY, width, height, fill: '#fff' }));

    Array.from(svg.children).forEach(child => {
      if(child.tagName === 'text' && !showFamilyNames) return;
      if(child.classList.contains('long-line') && !showLongLines) return;
      const copy = child.cloneNode(true);
      copy.removeAttribute('style');
      if(copy.tagName === 'text'){
        Object.entries({ 'font-size': 13, 'font-weight': 'bold', 'paint-order': 'stroke', stroke: '#fff', 'stroke-width': 4 })
          .forEach(([k, v]) => copy.setAttribute(k, v));
      }
      out.appendChild(copy);
    });

    cards.forEach(({ n, el }) => {
      const x = el.offsetLeft, y = el.offsetTop, w = el.offsetWidth, h = el.offsetHeight, mid = x + w / 2;
      out.appendChild(make('rect', { x, y, width: w, height: h, rx: 12, fill: n.passed ? '#eceff1' : '#fff', stroke: n.passed ? '#90a4ae' : (n.color || '#4aa3e0'), 'stroke-width': 3 }));
      const name = String(n.name || 'Unnamed');
      const words = name.split(' ');
      const lines = [''];
      words.forEach(word => {
        const joined = (lines[lines.length - 1] + ' ' + word).trim();
        if(joined.length > 15 && lines[lines.length - 1]) lines.push(word); else lines[lines.length - 1] = joined;
      });
      const hasPicture = n.img && (!forPng || n.img.startsWith('data:'));
      let textY = y + h / 2 - lines.length * 10;
      if(hasPicture){
        const size = Math.min(nodeSize, w - 20);
        out.appendChild(make('image', { href: n.img, x: mid - size / 2, y: y + 12, width: size, height: size }));
        textY = y + size + 34;
      }
      lines.forEach((line, i) => out.appendChild(make('text', { x: mid, y: textY + i * 20, 'text-anchor': 'middle', 'font-size': 16, 'font-weight': 'bold', fill: '#111' }, line)));
      const sex = n.gender === 'male' ? 'Male' : n.gender === 'female' ? 'Female' : '';
      const facts = [sex, n.passed ? 'Passed' : ''].filter(Boolean).join(' - ');
      if(facts) out.appendChild(make('text', { x: mid, y: textY + lines.length * 20 + 4, 'text-anchor': 'middle', 'font-size': 12, fill: '#556' }, facts));
    });
    return { text: new XMLSerializer().serializeToString(out), width, height };
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportSVG() {
    const picture = buildExportSvg(false);
    if(!picture){ customAlert('Add some wolves first, then export.'); return; }
    downloadBlob(new Blob([picture.text], { type: 'image/svg+xml;charset=utf-8' }), 'wolfplay-family-tree.svg');
  }

  function exportPNG() {
    const picture = buildExportSvg(true);
    if(!picture){ customAlert('Add some wolves first, then export.'); return; }
    const { text, width, height } = picture;
    // Sharp where possible, but within the size browsers can draw
    const zoom = Math.min(2, 16000 / Math.max(width, height), Math.sqrt(80e6 / (width * height)));
    const img = new Image();
    img.onload = () => {
      const sheet = document.createElement('canvas');
      sheet.width = Math.round(width * zoom);
      sheet.height = Math.round(height * zoom);
      sheet.getContext('2d').drawImage(img, 0, 0, sheet.width, sheet.height);
      sheet.toBlob(blob => {
        if(blob) downloadBlob(blob, 'wolfplay-family-tree.png');
        else customAlert('PNG export failed. Try Export SVG instead.');
      });
    };
    img.onerror = () => customAlert('PNG export failed. Try Export SVG instead.');
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
  }

  // Reset color button
  if(btnResetColor){
    btnResetColor.addEventListener('click', ()=>{
      if(!selectedId) return;
      model.nodes[selectedId].color = '#4aa3e0';
      if(inpColor) inpColor.value = '#4aa3e0';
      renderNode(model.nodes[selectedId]);
      drawLines();
      saveModel();
    });
  }

  // Reset background color button
  if(btnResetBgColor){
    btnResetBgColor.addEventListener('click', ()=>{
      if(!selectedId) return;
      model.nodes[selectedId].bgColor = '#ffffff';
      if(inpBgColor) inpBgColor.value = '#ffffff';
      renderNode(model.nodes[selectedId]);
      drawLines();
      saveModel();
    });
  }

  // --- button bindings (safe checks) ---
  if(btnAddWolf){
    btnAddWolf.addEventListener('click', () => {
      const pair = addParentPair ? addParentPair : null;
      // use addParentPair function
      if(typeof addParentPair === 'function') {
        const p = addParentPair(520,1);
        if(p && p[0]) selectNode(p[0]);
      } else {
        const id = createNode({ name:'Parent', gen:1 });
        selectNode(id);
      }
    });
  }

  // add parent to selected
  if(btnAddParent) btnAddParent.addEventListener('click', ()=>{
    if(!selectedId) return;
    const base = model.nodes[selectedId];
    const parentGenNumber = Math.max(0, base.gen - 1);
    const parentRole = GEN_TO_DEFAULT_ROLE[parentGenNumber] || 'Father';
    const id = createNode({ name:'Parent', gen: parentRole, x: base.x - 140 });
    // Add link directly to model (relationship features simplified)
    model.links.push([id, selectedId]);
    selectNode(id);
  });

  // add partner: create node and pair them
if (btnAddPartner) btnAddPartner.addEventListener('click', () => {
  if (!selectedId) return;

  const base = model.nodes[selectedId];

  const partnerId = createNode({
    name: 'Partner',
    gen: base.gen, // Keep same role for partner
    x: base.x + 140,
    role: 'Partner',
    preserveY: true // Don't reposition to generation line
  });

  // store partner relationship
  model.partners.push([selectedId, partnerId]);

  alignPartners(selectedId, partnerId);

  renderNode(model.nodes[selectedId]);
  renderNode(model.nodes[partnerId]);

  // ✅ IMPORTANT: clear first, then redraw
  clearLines();
  drawLines();

  saveModel();
  selectNode(partnerId);
});

  // add sibling button
  if(btnAddSibling) btnAddSibling.addEventListener('click', ()=>{
    addSiblingForSelected();
  });

  // add unconnected wolf button
  if(btnAddUnconnectedWolf) btnAddUnconnectedWolf.addEventListener('click', ()=>{
    addUnconnectedWolf();
  });

  // add grandparent button
  if(btnAddGrandparent) btnAddGrandparent.addEventListener('click', ()=>{
    addGrandparentForSelected();
  });

  // add cousin button
  if(btnAddCousin) btnAddCousin.addEventListener('click', ()=>{
    addCousinForSelected();
  });

  // add half-sibling button
  if(btnAddHalfSibling) btnAddHalfSibling.addEventListener('click', ()=>{
    addHalfSiblingForSelected();
  });

  // add child (centers under partner pair if exists)
  if(btnAddChild) btnAddChild.addEventListener('click', ()=>{
    addChildForSelected();
  });

  // Create sibling group button (from multi-selection)
  if(btnCreateSiblingGroup) btnCreateSiblingGroup.addEventListener('click', ()=>{
    if(multiSelection.size > 1){ applySiblingGroupFromSelection(); }
    else customAlert('Hold Ctrl/Cmd and click multiple nodes to multi-select, then click this button or press Enter.');
  });

  // Clear sibling group button
  if(btnClearSiblingGroup) btnClearSiblingGroup.addEventListener('click', ()=>{
    if(multiSelection.size > 0){
      customConfirm('Clear sibling group from selected nodes?', () => clearSiblingGroupFromSelection());
    } else if(selectedId){
      customConfirm('Clear sibling group for selected node (and its group)?', () => clearSiblingGroupForNode(selectedId));
    } else {
      customAlert('No selection. Use Ctrl/Cmd+click to multi-select nodes or select a single node.');
    }
  });

  // persistent multi-select toggle
  if(btnToggleMultiSelect){
    btnToggleMultiSelect.addEventListener('click', ()=> setMultiMode(!multiSelectMode));
  }

  // Keyboard shortcut for multi-select (M key).
  // Bugfix: this previously fired even while typing in a text field/textarea
  // (e.g. typing "Mom" into the name box would silently flip multi-select
  // mode on the 'M'), with no way to tell it had happened.
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    const isTyping = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable;
    if(isTyping) return;
    if((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey) setMultiMode(!multiSelectMode);
    // Escape closes the compare window first, then stops picking
    if(e.key === 'Escape'){
      const panel = document.getElementById('compare-panel');
      if(panel && !panel.classList.contains('hidden')) closeComparePanel();
      else if(multiSelectMode || multiSelection.size) setMultiMode(false);
    }
  });

  // Reset to defaults button
  if(btnResetDefaults){
    btnResetDefaults.addEventListener('click', ()=>{
      customConfirm('Reset all settings to defaults? This will not clear your family tree, only UI settings.', () => {
        localStorage.removeItem(SETTINGS_KEY);
        location.reload();
      });
    });
  }

  // delete (fallback)
  if(btnDeletePerson) btnDeletePerson.addEventListener('click', ()=>{
    if(!selectedId) return;
    customConfirm('Delete this person?', () => deleteNode(selectedId));
  });

  // apply image button
  if(btnApplyImage) btnApplyImage.addEventListener('click', ()=>{
    if(!selectedId) return;
    const url = inpImg?.value || '';
    model.nodes[selectedId].img = url;
    renderNode(model.nodes[selectedId]);
    saveModel();
  });

  // file upload handlers
  if(btnUploadImage){
    btnUploadImage.addEventListener('click', ()=>{
      fileImg?.click();
    });
  }

  if(fileImg){
    fileImg.addEventListener('change', (e)=>{
      const file = e.target.files?.[0];
      if(!file || !selectedId) return;
      
      const reader = new FileReader();
      reader.onload = (evt) => {
        try {
          const dataUrl = evt.target?.result;
          inpImg.value = dataUrl;
          model.nodes[selectedId].img = dataUrl;
          renderNode(model.nodes[selectedId]);
          saveModel();
          if(imgUploadStatus) imgUploadStatus.textContent = `✓ Uploaded: ${file.name}`;
          setTimeout(() => {
            if(imgUploadStatus) imgUploadStatus.textContent = '';
          }, 3000);
        } catch(err) {
          if(imgUploadStatus) imgUploadStatus.textContent = `✗ Error: ${err.message}`;
        }
      };
      reader.onerror = () => {
        if(imgUploadStatus) imgUploadStatus.textContent = '✗ Error reading file';
      };
      reader.readAsDataURL(file);
    });
  }

  if(btnClearUpload){
    btnClearUpload.addEventListener('click', ()=>{
      if(fileImg) fileImg.value = '';
      if(imgUploadStatus) imgUploadStatus.textContent = '';
    });
  }

  // export
  if(btnExport) btnExport.addEventListener('click', ()=>{
    const data = JSON.stringify(model, null, 2);
    const blob = new Blob([data], { type:'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'wolfplay-family-tree.json'; a.click();
    URL.revokeObjectURL(url);
  });

  // import
  if(btnImport && inputImportFile){
    btnImport.addEventListener('click', ()=> inputImportFile.click());
    inputImportFile.addEventListener('change', e=>{
      const f = e.target.files[0];
      if(!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        try{
          const data = JSON.parse(reader.result);
          const beforeImport = JSON.stringify(model);
          // clear current UI
          Object.keys(model.nodes).forEach(id=>{ const el=document.getElementById(id); if(el) el.remove(); });
          model = data;
          ensureModelShape();
          normalizeImportedNodes();
          recalculateGenerations();
          Object.values(model.nodes).forEach(renderNode);
          drawLines();
          undoStack.push(beforeImport);
          if(undoStack.length > MAX_HISTORY) undoStack.shift();
          redoStack = [];
          persistModel();
          updateUndoRedoButtons();
          customConfirm('Import complete (' + Object.keys(model.nodes).length + ' wolves). Auto-arrange them by generation now?',
            () => autoArrangeTree(),
            () => {});
        }catch(err){ customAlert('Invalid JSON file'); }
      };
      reader.readAsText(f);
    });
  }


  const inputMergeFile = document.getElementById('merge-file');
  const btnMerge = document.getElementById('merge-json');

  // ── Merge import ────────────────────────────────────────────────────────────
  // Unlike "Import JSON" (which wipes the whole tree and replaces it), this
  // ADDS to the current tree: brand-new nodes/links/partners/relationships
  // come in as-is, but for a node that already exists (same id — e.g. one
  // you've captured again from the WolfPlay capture bookmarklet, or hand-
  // edited in this app), every field you've already filled in here (x/y
  // position, bio, color, notes, shape, a custom name, etc.) is left alone.
  // Only fields that are still empty on the existing node get filled in
  // from the import. This is what you want when periodically re-importing
  // a growing capture-bookmarklet export: it won't undo manual edits.
  function mergeModel(data) {
    if(!data || typeof data !== 'object') throw new Error('Invalid file');
    const incomingNodes = data.nodes || {};
    const incomingLinks = Array.isArray(data.links) ? data.links : [];
    const incomingPartners = Array.isArray(data.partners) ? data.partners : [];
    const incomingRels = Array.isArray(data.relationships) ? data.relationships : [];

    let addedNodes = 0, filledNodes = 0, addedLinks = 0, addedPartners = 0, addedRels = 0;

    Object.keys(incomingNodes).forEach(id => {
      const incoming = incomingNodes[id];
      const existing = model.nodes[id];
      if(!existing){
        model.nodes[id] = incoming;
        addedNodes++;
        return;
      }
      let filledAny = false;
      Object.keys(incoming).forEach(key => {
        const curVal = existing[key];
        // Only fill truly-empty fields; 0/false are legitimate values
        // (e.g. x:0), so only undefined/null/'' count as "empty".
        if(curVal === undefined || curVal === null || curVal === ''){
          if(incoming[key] !== undefined && incoming[key] !== null && incoming[key] !== ''){
            existing[key] = incoming[key];
            filledAny = true;
          }
        }
      });
      if(filledAny) filledNodes++;
    });

    incomingLinks.forEach(l => {
      if(!model.nodes[l[0]] || !model.nodes[l[1]]) return; // skip dangling refs
      const exists = model.links.some(ex => ex[0] === l[0] && ex[1] === l[1]);
      if(!exists){ model.links.push([l[0], l[1]]); addedLinks++; }
    });

    incomingPartners.forEach(p => {
      if(!model.nodes[p[0]] || !model.nodes[p[1]]) return;
      const exists = model.partners.some(ex => ex.includes(p[0]) && ex.includes(p[1]));
      if(!exists){ model.partners.push(p); addedPartners++; }
    });

    incomingRels.forEach(r => {
      if(!r || !Array.isArray(r.nodes)) return;
      const exists = model.relationships.some(ex =>
        ex.type === r.type && ex.nodes.length === r.nodes.length && ex.nodes.every(n => r.nodes.includes(n))
      );
      if(!exists){ model.relationships.push(r); addedRels++; }
    });

    return { addedNodes, filledNodes, addedLinks, addedPartners, addedRels };
  }

  if(btnMerge && inputMergeFile){
    btnMerge.addEventListener('click', () => inputMergeFile.click());
    inputMergeFile.addEventListener('change', e => {
      const f = e.target.files[0];
      if(!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        try{
          const data = JSON.parse(reader.result);
          const result = mergeModel(data);
          ensureModelShape();
          normalizeImportedNodes();
          recalculateGenerations();
          Object.values(model.nodes).forEach(renderNode);
          drawLines();
          saveModel();
          const summary = `Merge complete:\n`
            + `• ${result.addedNodes} new wolves added\n`
            + `• ${result.filledNodes} existing wolves had empty fields filled in\n`
            + `• ${result.addedLinks} new parent-child links\n`
            + `• ${result.addedPartners} new partner links\n`
            + `• ${result.addedRels} new relationships\n\n`
            + `Your existing positions, bios, colors, and other filled-in fields were left untouched.`;
          // Newly-merged-in nodes have no x/y of their own (or land wherever
          // the imported file happened to place them), so they tend to pile
          // up on top of each other or overlap the existing tree. Offer the
          // same auto-arrange-by-generation pass Import JSON offers, rather
          // than leaving the user to untangle it by hand. Only bother asking
          // if the merge actually changed anything layout-relevant.
          if(result.addedNodes > 0 || result.addedLinks > 0 || result.addedPartners > 0){
            customConfirm(summary + `\n\nAuto-arrange all wolves by generation now so the new ones don't overlap?`,
              () => autoArrangeTree(),
              () => {});
          } else {
            customAlert(summary);
          }
        }catch(err){ customAlert('Invalid JSON file — could not merge.'); }
        inputMergeFile.value = '';
      };
      reader.readAsText(f);
    });
  }

  // ── Import cleanup ─────────────────────────────────────────────────────────
  // Make imported dates usable by the date inputs, derive season steps and
  // passed status so ages/labels work right after an import.
  function normalizeDateString(v) {
    if (!v) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    const d = new Date(v);
    if (!isNaN(d)) {
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      return d.getFullYear() + '-' + mm + '-' + dd;
    }
    return ''; // not a recognisable date
  }
  function normalizeImportedNodes() {
    // One-time: 'primary' used to be the unchangeable default, which made every line blue.
    if (!model.lineageAutoMigrated) {
      Object.values(model.nodes).forEach(n => { if (!n.lineageLine || n.lineageLine === 'primary') n.lineageLine = 'auto'; });
      model.lineageAutoMigrated = true;
    }
    Object.values(model.nodes).forEach(n => {
      const rawBirth = n.birthDate, rawDeath = n.deathDate;
      n.birthDate = normalizeDateString(rawBirth);
      n.deathDate = normalizeDateString(rawDeath);
      // keep unreadable text so nothing is lost
      if (rawBirth && !n.birthDate) n.notes = ((n.notes ? n.notes + '\n' : '') + 'Imported birthdate: ' + rawBirth);
      if (rawDeath && !n.deathDate) n.notes = ((n.notes ? n.notes + '\n' : '') + 'Imported deathdate: ' + rawDeath);
      if (n.birthDate) n.birthSeasonStep = dateToSeasonStep(new Date(n.birthDate + 'T00:00:00'));
      else delete n.birthSeasonStep;
      if (n.deathDate) n.passed = true;
      if (typeof n.gameAge === 'number' && !n.deathDate) {
        const gd = normalizeDateString(n.gameAgeDate);
        if (gd) n.gameAgeStep = dateToSeasonStep(new Date(gd + 'T00:00:00'));
        else if (typeof n.gameAgeStep !== 'number') { delete n.gameAge; }
      }
    });
  }

  // ── Auto-arrange: layered family-tree layout ───────────────────────────────
  // Rows = generation (from recalculateGenerations). Couples are kept side by
  // side, columns are ordered to minimise crossings (barycenter sweeps), and
  // children are centred under their parents.
  function autoArrangeTree() {
    recalculateGenerations();
    const ids = Object.keys(model.nodes);
    if (!ids.length) return;
    // Measure the real on-screen cards so nothing overlaps whatever the node size / label length
    let maxW = 0, maxH = 0;
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) { maxW = Math.max(maxW, el.offsetWidth); maxH = Math.max(maxH, el.offsetHeight); }
    });
    const GAP = Math.max(180, (maxW || 150) + 60);        // distance between card left edges
    const ROW = Math.max(160, (maxH || 200) + 130);        // distance between generation rows
    genSpacing = ROW;
    for (let i = 0; i < genY.length; i++) genY[i] = 80 + i * ROW;
    if (genSpacingSlider) { genSpacingSlider.max = Math.max(parseInt(genSpacingSlider.max, 10) || 300, ROW); genSpacingSlider.value = ROW; }
    if (genSpacingDisplay) genSpacingDisplay.textContent = ROW + 'px';

    const parentsOf = {}, childrenOf = {};
    ids.forEach(id => { parentsOf[id] = []; childrenOf[id] = []; });
    model.links.forEach(([p, c]) => {
      if (model.nodes[p] && model.nodes[c]) { parentsOf[c].push(p); childrenOf[p].push(c); }
    });

    // group partners (union-find) so couples stay adjacent
    const uf = {}; ids.forEach(id => uf[id] = id);
    const find = x => uf[x] === x ? x : (uf[x] = find(uf[x]));
    model.partners.forEach(([a, b]) => {
      if (model.nodes[a] && model.nodes[b] && model.nodes[a].gen === model.nodes[b].gen) uf[find(a)] = find(b);
    });

    const maxGen = Math.max(...ids.map(id => model.nodes[id].gen));
    const rows = [];
    for (let g = 0; g <= maxGen; g++) {
      const byRoot = {};
      ids.filter(id => model.nodes[id].gen === g).sort((a, b) =>
        (model.nodes[a].name || '').localeCompare(model.nodes[b].name || '')).forEach(id => {
        (byRoot[find(id)] = byRoot[find(id)] || []).push(id);
      });
      // Within a block, walk from mate to mate so partners end up neighbours
      const mates = id => model.partners.filter(p => p.includes(id)).map(p => p[0] === id ? p[1] : p[0]);
      rows.push(Object.values(byRoot).map(unit => {
        const ordered = [];
        const walk = id => {
          if (ordered.includes(id) || !unit.includes(id)) return;
          ordered.push(id);
          mates(id).forEach(walk);
        };
        unit.slice().sort((a, b) => mates(a).length - mates(b).length).forEach(walk);
        return ordered;
      })); // each unit = array of node ids
    }

    const posIndex = {}; // node id -> column index within its row
    const reindex = () => rows.forEach(row => { let i = 0; row.forEach(u => u.forEach(id => posIndex[id] = i++)); });
    reindex();

    const avg = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
    const sortRow = (g, useChildren) => {
      const row = rows[g];
      const keyed = row.map((u, i) => {
        let nbrs = [];
        u.forEach(id => {
          nbrs = nbrs.concat(parentsOf[id]);
          if (useChildren) nbrs = nbrs.concat(childrenOf[id]);
        });
        const k = avg(nbrs.map(id => posIndex[id]).filter(v => v !== undefined));
        return { u, k: k === null ? Infinity : k, i };
      });
      keyed.sort((a, b) => (a.k === b.k ? a.i - b.i : a.k - b.k));
      rows[g] = keyed.map(x => x.u);
      reindex();
    };
    for (let it = 0; it < 4; it++) {
      for (let g = 1; g <= maxGen; g++) sortRow(g, false);       // top-down
      for (let g = maxGen - 1; g >= 0; g--) {                     // bottom-up (by children)
        const row = rows[g];
        const keyed = row.map((u, i) => {
          let kids = []; u.forEach(id => kids = kids.concat(childrenOf[id]));
          const k = avg(kids.map(id => posIndex[id]).filter(v => v !== undefined));
          return { u, k: k === null ? Infinity : k, i };
        });
        keyed.sort((a, b) => (a.k === Infinity && b.k === Infinity) ? a.i - b.i : (a.k === b.k ? a.i - b.i : a.k - b.k));
        // units with no children keep their slot relative position
        const fixed = keyed.filter(x => x.k === Infinity), moved = keyed.filter(x => x.k !== Infinity);
        rows[g] = moved.concat(fixed).map(x => x.u);
        reindex();
      }
    }

    // assign x: aim for centre of parents, then push apart to avoid overlap
    const X0 = 120;
    const xOf = {};
    rows.forEach((row, g) => {
      const desired = row.map((u, i) => {
        const ps = []; u.forEach(id => parentsOf[id].forEach(p => { if (xOf[p] !== undefined) ps.push(xOf[p]); }));
        const w = (u.length - 1) * GAP;
        return ps.length ? avg(ps) - w / 2 : null;
      });
      let cursor = X0 - GAP;
      const starts = row.map((u, i) => {
        const w = (u.length - 1) * GAP;
        const want = desired[i] === null ? cursor + GAP : desired[i];
        const start = Math.max(want, cursor + GAP);
        cursor = start + w;
        return start;
      });
      row.forEach((u, i) => u.forEach((id, j) => { xOf[id] = starts[i] + j * GAP; }));
    });

    // keep everything on-canvas (shift right if anything went negative)
    const minX = Math.min(...Object.values(xOf));
    const shift = minX < X0 ? X0 - minX : 0;

    ids.forEach(id => {
      const n = model.nodes[id];
      n.x = xOf[id] + shift;
      n.y = genY[n.gen] !== undefined ? genY[n.gen] : genY[genY.length - 1] + (n.gen - genY.length + 1) * genSpacing;
      renderNode(n);
    });
    drawLines();
    saveModel();
    if (typeof saveSettings === 'function') saveSettings();
    if (typeof fitToScreen === 'function') setTimeout(fitToScreen, 50);
    showToast('Tree arranged by generation', '🌳');
  }
  const btnAutoArrange = document.getElementById('btn-auto-arrange');
  if (btnAutoArrange) btnAutoArrange.addEventListener('click', () => {
    customConfirm('Auto-arrange all wolves by generation? (You can Undo with Ctrl+Z.)', () => autoArrangeTree());
  });

  // new file
  if(btnNewFile) btnNewFile.addEventListener('click', ()=>{
    // Open the Slots Manager so the user can pick an empty slot or create one,
    // rather than silently wiping the active tree.
    const slotsModal = document.getElementById('slots-modal');
    if(slotsModal){ renderSlotCards(); slotsModal.classList.remove('hidden'); }
  });

  // Undo/Redo buttons
  if(btnUndo) btnUndo.addEventListener('click', undo);
  if(btnRedo) btnRedo.addEventListener('click', redo);
  
  // Keyboard shortcuts for undo/redo and delete
document.addEventListener('keydown', e => {

  const t = e.target;

  // ✅ NEVER hijack keys while typing
  const isTyping =
    t.tagName === 'INPUT' ||
    t.tagName === 'TEXTAREA' ||
    t.isContentEditable;

  // === Undo ===
  if (!isTyping && (e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
    e.preventDefault();
    undo();
    return;
  }

  // === Redo ===
  if (!isTyping && (e.ctrlKey || e.metaKey) &&
      (e.key === 'y' || (e.key === 'z' && e.shiftKey))) {
    e.preventDefault();
    redo();
    return;
  }

  // === Enter (sibling group) ===
  if (!isTyping && e.key === 'Enter') {
    if (multiSelection.size > 1) {
      e.preventDefault();
      applySiblingGroupFromSelection();
      return;
    }
  }


  // === Backspace (delete) ===
  if (!isTyping && !readOnlyMode && (e.key === 'Backspace' || e.key === 'Delete') && (selectedId || multiSelection.size > 0)) {
    e.preventDefault();
    const ids = [...new Set([...(selectedId ? [selectedId] : []), ...multiSelection])].filter(id => model.nodes[id]);
    if (ids.length === 0) return;
    const msg = ids.length === 1 ? 'Delete this person?' : `Delete ${ids.length} people?`;
    customConfirm(msg, () => deleteNodes(ids));
  }

  // === Ctrl+S (manual save) ===
  if (!isTyping && (e.ctrlKey || e.metaKey) && e.key === 's') {
    e.preventDefault();
    saveModel();
    if(saveStatus) saveStatus.textContent = slotSaveFailed ? 'Save failed' : 'Manually Saved';
    setTimeout(() => { if(saveStatus) saveStatus.textContent = slotSaveFailed ? 'Save failed' : 'Autosaved'; }, 2000);
  }

});

  // Generation spacing slider
  if(genSpacingSlider){
    genSpacingSlider.addEventListener('input', (e)=>{
      genSpacing = parseInt(e.target.value, 10);
      if(genSpacingDisplay) genSpacingDisplay.textContent = genSpacing + 'px';
      // Update genY array dynamically
      genY[0] = 80;
      for(let i = 1; i < genY.length; i++) genY[i] = genY[i-1] + genSpacing;
      // Reposition all nodes to new generation rows
      Object.values(model.nodes).forEach(n => {
        n.y = 80 + (n.gen || 0) * genSpacing;
        renderNode(n);
      });
      drawLines();
      saveModel();
      saveSettings();
    });
  }

  // Node size slider
  if(nodeSizeSlider){
    nodeSizeSlider.addEventListener('input', (e)=>{
      nodeSize = parseInt(e.target.value, 10);
      if(nodeSizeDisplay) nodeSizeDisplay.textContent = nodeSize + 'px';
      Object.values(model.nodes).forEach(renderNode);
      drawLines();
      saveSettings();
    });
  }

  // Theme selector
  if(themeSelector){
    themeSelector.addEventListener('change', (e)=>{
      currentTheme = e.target.value || 'light';
      document.body.className = ''; // clear all theme classes
      document.body.classList.add('theme-' + currentTheme);
      saveSettings();
      scheduleDrawLines();
    });
  }

  // when the window resizes we also need to reposition lines in case node
  // dimensions changed or only the wrapper metrics affected the toolbar etc.
  window.addEventListener('resize', () => {
    applyTransform();
    scheduleDrawLines();
  });

  // Lineage highlight buttons





  // tabs
  document.querySelectorAll('.tab').forEach(tab=>{
    tab.addEventListener('click', ()=>{
      document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));
      document.querySelectorAll('.panel').forEach(p=>p.classList.remove('active'));
      tab.classList.add('active');
      const panelId = tab.dataset.tab;
      if(panelId) document.getElementById(panelId).classList.add('active');
    });
  });

  // deselect when clicking empty canvas
  canvas.addEventListener('click', ()=> deselect());

  // --- pan / zoom ---
  function applyTransform() {
    canvas.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
    svg.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
    // Far out, cards switch to big names so they stay readable
    [canvas, svg].forEach(el => {
      el.classList.toggle('zoomed-out', showBigNames && scale < 0.75);
      el.style.setProperty('--zoom-inv', 1 / scale);
    });
    const info = document.getElementById('wolf-info');
    if(info) info.hidden = true;
    if(minimapVisible) updateMinimapViewport();
  }
  applyTransform();
  window.addEventListener('resize', applyTransform);

  // --- Fit to screen ---
  // Computes the bounding box of every node and sets pan/scale so the
  // whole tree is visible at once, instead of the user having to
  // scroll-zoom around blindly to find where everything ended up.
  function fitToScreen() {
    const nodes = Object.values(model.nodes);
    if(nodes.length === 0){ showToast('Nothing to fit — tree is empty', '⤢'); return; }
    const nodeW = 150, nodeH = 170; // approx card footprint, matches .person width + label/badges
    const xs0 = nodes.map(n => n.x || 0);
    const ys0 = nodes.map(n => n.y || 0);
    const minX = Math.min(...xs0) - 20;
    const maxX = Math.max(...xs0) + nodeW + 20;
    const minY = Math.min(...ys0) - 20;
    const maxY = Math.max(...ys0) + nodeH + 20;
    const contentW = Math.max(maxX - minX, 1);
    const contentH = Math.max(maxY - minY, 1);
    const wrapRect = canvasWrap.getBoundingClientRect();
    const newScale = Math.min(wrapRect.width / contentW, wrapRect.height / contentH, 1.5);
    scale = Math.max(newScale, 0.08);
    panX = (wrapRect.width - contentW * scale) / 2 - minX * scale;
    panY = (wrapRect.height - contentH * scale) / 2 - minY * scale;
    applyTransform();
    drawLines();
    updateMinimapViewport();
  }
  const btnFitScreen = document.getElementById('btn-fit-screen');
  if(btnFitScreen) btnFitScreen.addEventListener('click', fitToScreen);

  // --- Mini-map ---
  // A small bird's-eye SVG of every node's position, with a draggable
  // rectangle showing the current viewport — lets the user jump around
  // a large tree without having to pan blindly or zoom all the way out.
  const minimapEl = document.getElementById('minimap');
  const minimapSvg = document.getElementById('minimap-svg');
  const btnToggleMinimap = document.getElementById('btn-toggle-minimap');
  const MINIMAP_W = 200, MINIMAP_H = 140;

  function minimapBounds() {
    const nodes = Object.values(model.nodes);
    if(nodes.length === 0) return { minX: 0, minY: 0, maxX: 800, maxY: 600 };
    const xs = nodes.map(n => n.x || 0);
    const ys = nodes.map(n => n.y || 0);
    return {
      minX: Math.min(...xs) - 60,
      minY: Math.min(...ys) - 60,
      maxX: Math.max(...xs) + 210,
      maxY: Math.max(...ys) + 230
    };
  }

  function renderMinimap() {
    if(!minimapSvg || !minimapVisible) return;
    const b = minimapBounds();
    const w = Math.max(b.maxX - b.minX, 1), h = Math.max(b.maxY - b.minY, 1);
    const mScale = Math.min(MINIMAP_W / w, MINIMAP_H / h);
    const offX = (MINIMAP_W - w * mScale) / 2 - b.minX * mScale;
    const offY = (MINIMAP_H - h * mScale) / 2 - b.minY * mScale;
    minimapSvg.dataset.scale = mScale;
    minimapSvg.dataset.offx = offX;
    minimapSvg.dataset.offy = offY;

    let svgHtml = '';
    Object.values(model.nodes).forEach(n => {
      const x = (n.x || 0) * mScale + offX, y = (n.y || 0) * mScale + offY;
      svgHtml += `<rect x="${x}" y="${y}" width="${Math.max(150 * mScale, 3)}" height="${Math.max(200 * mScale, 4)}" rx="1" fill="${n.passed ? '#90a4ae' : '#2e8bd8'}"></rect>`;
    });
    minimapSvg.innerHTML = svgHtml + '<rect class="minimap-viewport" id="minimap-viewport-rect" x="0" y="0" width="0" height="0"></rect>';
    updateMinimapViewport();
  }

  function updateMinimapViewport() {
    if(!minimapSvg || !minimapVisible) return;
    const mScale = parseFloat(minimapSvg.dataset.scale || '0');
    const offX = parseFloat(minimapSvg.dataset.offx || '0');
    const offY = parseFloat(minimapSvg.dataset.offy || '0');
    const rect = document.getElementById('minimap-viewport-rect');
    if(!rect || !mScale) return;
    const wrapRect = canvasWrap.getBoundingClientRect();
    // Visible canvas-space rectangle given current pan/scale
    const vx = -panX / scale, vy = -panY / scale;
    const vw = wrapRect.width / scale, vh = wrapRect.height / scale;
    rect.setAttribute('x', vx * mScale + offX);
    rect.setAttribute('y', vy * mScale + offY);
    rect.setAttribute('width', Math.max(vw * mScale, 2));
    rect.setAttribute('height', Math.max(vh * mScale, 2));
  }

  if(btnToggleMinimap && minimapEl){
    btnToggleMinimap.addEventListener('click', () => {
      minimapVisible = !minimapVisible;
      minimapEl.classList.toggle('visible', minimapVisible);
      if(minimapVisible) renderMinimap();
      saveSettings();
    });
  }

  // Click/drag on the mini-map to jump the main view there
  if(minimapSvg){
    let minimapDragging = false;
    function jumpToMinimapPoint(clientX, clientY){
      const rect = minimapSvg.getBoundingClientRect();
      const mScale = parseFloat(minimapSvg.dataset.scale || '0');
      const offX = parseFloat(minimapSvg.dataset.offx || '0');
      const offY = parseFloat(minimapSvg.dataset.offy || '0');
      if(!mScale) return;
      const mx = (clientX - rect.left) * (MINIMAP_W / rect.width);
      const my = (clientY - rect.top) * (MINIMAP_H / rect.height);
      const canvasX = (mx - offX) / mScale;
      const canvasY = (my - offY) / mScale;
      const wrapRect = canvasWrap.getBoundingClientRect();
      panX = wrapRect.width / 2 - canvasX * scale;
      panY = wrapRect.height / 2 - canvasY * scale;
      applyTransform();
      drawLines();
      updateMinimapViewport();
    }
    minimapSvg.addEventListener('mousedown', e => { minimapDragging = true; jumpToMinimapPoint(e.clientX, e.clientY); });
    document.addEventListener('mousemove', e => { if(minimapDragging) jumpToMinimapPoint(e.clientX, e.clientY); });
    document.addEventListener('mouseup', () => { minimapDragging = false; });
  }

  let panning = false, panStart = {x:0,y:0}, panInit = {x:0,y:0};
  // Clicking empty canvas space (not a node, not while panning) clears
  // both the single selection and any multi-selection — previously the
  // only way to back out of a multi-select was to ctrl-click every node
  // again one at a time.
  canvasWrap.addEventListener('click', e=>{
    if(e.target === canvasWrap || e.target === canvas || e.target.id === 'lines'){
      endSearch();
      clearMultiSelection();
      deselect();
    }
  });

  // Right-drag moves the tree, so the browser's own menu (Copy etc.) stays
  // away from it. Text boxes keep their menu for pasting.
  let rightDragFrom = null, rightDragged = false;
  document.addEventListener('mousedown', e => {
    if(e.button !== 2) return;
    rightDragFrom = canvasWrap.contains(e.target) ? { x: e.clientX, y: e.clientY } : null;
    rightDragged = false;
  }, true);
  document.addEventListener('mousemove', e => {
    if(rightDragFrom && (e.buttons & 2) && Math.hypot(e.clientX - rightDragFrom.x, e.clientY - rightDragFrom.y) > 4) rightDragged = true;
  }, true);
  document.addEventListener('contextmenu', e => {
    const typing = e.target.closest && e.target.closest('input, textarea, [contenteditable="true"]');
    if(rightDragged){ e.preventDefault(); e.stopPropagation(); }
    else if(!typing && canvasWrap.contains(e.target)) e.preventDefault();
    rightDragFrom = null;
    rightDragged = false;
  }, true);
  canvasWrap.addEventListener('mousedown', e=>{
    if(e.button === 1 || e.button === 2){
      panning = true;
      panStart = { x: e.clientX, y: e.clientY };
      panInit = { x: panX, y: panY };
      canvasWrap.style.cursor = 'grabbing';
      e.preventDefault();
    }
  });
  document.addEventListener('mousemove', e=>{
    if(!panning) return;
    panX = panInit.x + (e.clientX - panStart.x);
    panY = panInit.y + (e.clientY - panStart.y);
    applyTransform();
    drawLines();
  });
  document.addEventListener('mouseup', e=>{
    if(panning){ panning = false; canvasWrap.style.cursor = ''; saveModel(); }
  });

  canvasWrap.addEventListener('wheel', e=>{
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const delta = -e.deltaY * 0.0015;
    const newScale = clamp(scale * (1 + delta), MIN_SCALE, MAX_SCALE);
    const factor = newScale / scale;
    panX = mx - factor * (mx - panX);
    panY = my - factor * (my - panY);
    scale = newScale;
    applyTransform();
    drawLines();
  });

  // Greys out Undo/Redo whenever their stack is empty, so it's visually
  // obvious before you click that there's nothing to undo/redo.
  function updateUndoRedoButtons(){
    const undoBtn = document.getElementById('undo-btn');
    const redoBtn = document.getElementById('redo-btn');
    if(undoBtn) undoBtn.disabled = undoStack.length === 0;
    if(redoBtn) redoBtn.disabled = redoStack.length === 0;
  }

  // Another tab saved the trees: take its copy, so this tab's older one
  // doesn't overwrite that work the next time it saves.
  window.addEventListener('storage', (e) => {
    if(e.key !== SLOTS_KEY || !e.newValue) return;
    let incoming;
    try{ incoming = JSON.parse(e.newValue); }catch(err){ return; }
    if(!incoming || Object.keys(incoming).length === 0) return;
    familyTreeSlots = incoming;
    if(!familyTreeSlots[currentSlotId]) currentSlotId = Object.keys(familyTreeSlots)[0];

    if(JSON.stringify(familyTreeSlots[currentSlotId].model) !== JSON.stringify(model)){
      clearTimeout(historyTimer);
      historyTimer = null;
      undoStack = [];
      redoStack = [];
      updateUndoRedoButtons();
      deselect();
      clearMultiSelection();
      Object.keys(model.nodes).forEach(id => {
        const el = document.getElementById(id);
        if(el) el.remove();
      });
      loadCurrentSlot();
      showToast('Updated with changes from another tab', '🗂');
    }
    updateSlotSelector();
    updateSlotDisplay();
  });

  // --- save/load with undo/redo ---
  // Writes the current model to the active slot and legacy key WITHOUT
  // touching the undo stack. Used by undo/redo/import, which must persist
  // their result or the next reload brings back the old state.
  function persistModel() {
    try{
      lastSnapshot = takeSnapshot();
      saveCurrentSlot();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(model));
    }catch(e){
      console.warn('persist failed', e);
      if(saveStatus) saveStatus.textContent = 'Save failed';
    }
  }

  // The tree as text, with the auto-detected relationships brought up to date
  // first so that redrawing alone never counts as a change.
  function takeSnapshot() {
    detectRelationships();
    return JSON.stringify(model);
  }

  // Adds one undo step for everything that changed since the last one. Runs
  // once the current click has completely finished, so an action that saves
  // several times (or edits after saving) is still a single step.
  function commitHistory() {
    clearTimeout(historyTimer);
    historyTimer = null;
    const current = takeSnapshot();
    if(current === lastSnapshot) return; // nothing changed (e.g. just panning)
    // Still typing in the same box for the same wolf? Then it's the same step.
    const field = document.activeElement;
    const key = field && field.matches('#inspector textarea, #inspector input[type="text"], #inspector input[type="number"], #inspector input:not([type])')
      ? selectedId + '|' + field.id : null;
    const sameBurst = key !== null && key === typingKey && Date.now() - typingAt < 1500;
    typingKey = key;
    typingAt = Date.now();

    if(lastSnapshot !== null){
      if(!sameBurst){
        undoStack.push(lastSnapshot);
        if(undoStack.length > MAX_HISTORY) undoStack.shift();
      }
      redoStack = []; // clear redo when new change is made
    }
    persistModel();
    updateUndoRedoButtons();
  }

  function saveModel() {
    try{
      if(historyTimer === null) historyTimer = setTimeout(commitHistory, 0);

      // Save to current slot
      saveCurrentSlot();

      // Also save legacy format for backward compatibility
      localStorage.setItem(STORAGE_KEY, JSON.stringify(model));

      if(saveStatus) saveStatus.textContent = slotSaveFailed ? 'Save failed' : 'Autosaved';
      if(selectedId) refreshInspectorExtras();
      if(minimapVisible) renderMinimap();
      updateUndoRedoButtons();
    }catch(e){
      console.warn('save failed',e);
      if(saveStatus) saveStatus.textContent='Save failed';
    }
  }
  
  // Swaps the whole tree for a saved snapshot, removing the old cards first so
  // wolves that no longer exist don't stay on screen.
  function restoreSnapshot(snapshot) {
    const keepSelected = selectedId;
    typingKey = null;
    deselect();
    clearMultiSelection();
    Object.keys(model.nodes).forEach(id => {
      const el = document.getElementById(id);
      if(el) el.remove();
    });
    model = JSON.parse(snapshot);
    ensureModelShape();
    Object.values(model.nodes).forEach(renderNode);
    drawLines();
    if(keepSelected && model.nodes[keepSelected]) selectNode(keepSelected);
    renderSiblingGroupsPanel();
    persistModel();
  }

  function undo() {
    if(historyTimer !== null) commitHistory();
    if(undoStack.length === 0){ showToast('Nothing to undo', '↶'); return; }
    // Push current state to redo stack
    redoStack.push(JSON.stringify(model));
    // Pop and restore previous state
    const prevState = undoStack.pop();
    if(prevState){
      restoreSnapshot(prevState);
      if(saveStatus) saveStatus.textContent = 'Undo';
      if(minimapVisible) renderMinimap();
      showToast('Undid last change', '↶');
      updateUndoRedoButtons();
    }
  }
  
  function redo() {
    if(historyTimer !== null) commitHistory();
    if(redoStack.length === 0){ showToast('Nothing to redo', '↷'); return; }
    // Push current state to undo stack
    undoStack.push(JSON.stringify(model));
    // Pop and restore next state
    const nextState = redoStack.pop();
    if(nextState){
      restoreSnapshot(nextState);
      if(saveStatus) saveStatus.textContent = 'Redo';
      if(minimapVisible) renderMinimap();
      showToast('Redid change', '↷');
      updateUndoRedoButtons();
    }
  }
  
  function loadModel() {
    // Initialize slots first
    initializeSlots();

    // Try to load from current slot, fallback to legacy storage
    if(familyTreeSlots[currentSlotId]){
      model = JSON.parse(JSON.stringify(familyTreeSlots[currentSlotId].model));
      ensureModelShape();
      Object.values(model.nodes).forEach(renderNode);
      drawLines();
      return true;
    }

    // Fallback to legacy storage
    const raw = localStorage.getItem(STORAGE_KEY);
    if(!raw) return false;
    try{
      model = JSON.parse(raw);
      ensureModelShape();
      normalizeImportedNodes(); // fixes dates like "Mar 24, 2026" saved by earlier imports
      // Save to current slot
      saveCurrentSlot();
      Object.values(model.nodes).forEach(renderNode);
      drawLines();
      return true;
    }catch(e){ console.warn('load failed', e); return false; }
  }

  // Load UI settings (global shape, generation spacing, toggles)
  function loadSettings() {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if(!raw) return;
    try{
      const settings = JSON.parse(raw);
      if(settings.globalShape){
        globalShape = settings.globalShape;
        if(globalShapeSel) globalShapeSel.value = globalShape;
        Object.values(model.nodes).forEach(renderNode);
      }
      if(settings.genSpacing){
        genSpacing = settings.genSpacing;
        if(genSpacingSlider){
          genSpacingSlider.max = Math.max(600, genSpacing);
          genSpacingSlider.value = genSpacing;
        }
        if(genSpacingDisplay) genSpacingDisplay.textContent = genSpacing + 'px';
        genY[0] = 80;
        for(let i = 1; i < genY.length; i++) genY[i] = genY[i-1] + genSpacing;
        // Don't reposition nodes when loading settings - preserve manual positioning
        // Object.values(model.nodes).forEach(n => {
        //   n.y = genY[n.gen] || n.y;
        //   renderNode(n);
        // });
      }
      if(typeof settings.showGenLabels !== 'undefined'){
        showGenLabels = settings.showGenLabels;
        if(chkToggleGen) chkToggleGen.checked = showGenLabels;
      }
      if(typeof settings.showSiblingLines !== 'undefined'){
        showSiblingLines = settings.showSiblingLines;
        if(chkToggleSibling) chkToggleSibling.checked = showSiblingLines;
      }
      if(typeof settings.showLineageLines !== 'undefined'){
        showLineageLines = settings.showLineageLines;
        if(chkToggleLineage) chkToggleLineage.checked = showLineageLines;
      }
      if(settings.currentTheme){
        currentTheme = settings.currentTheme;
        document.body.className = ''; // clear all theme classes
        document.body.classList.add('theme-' + currentTheme);
        if(themeSelector) themeSelector.value = currentTheme;
      }
      if(settings.nodeSize){
        nodeSize = settings.nodeSize;
        document.documentElement.style.setProperty('--node-size', nodeSize + 'px');
        if(nodeSizeSlider) nodeSizeSlider.value = nodeSize;
        if(nodeSizeDisplay) nodeSizeDisplay.textContent = nodeSize + 'px';
        Object.values(model.nodes).forEach(renderNode);
      }
      const restore = (id, value) => { const box = document.getElementById(id); if(box) box.checked = value; };
      if(typeof settings.showBigNames !== 'undefined') restore('toggle-big-names', showBigNames = settings.showBigNames);
      if(typeof settings.showFamilyNames !== 'undefined') restore('toggle-family-names', showFamilyNames = settings.showFamilyNames);
      if(typeof settings.showExtendedLines !== 'undefined') restore('toggle-extended-lines', showExtendedLines = settings.showExtendedLines);
      svg.classList.toggle('no-family-names', !showFamilyNames);
      if(settings.longLinesV2 && typeof settings.showLongLines !== 'undefined') restore('toggle-long-lines', showLongLines = settings.showLongLines);
      svg.classList.toggle('show-long', showLongLines);
      if(settings.minimapVisible){
        minimapVisible = true;
        const mini = document.getElementById('minimap');
        if(mini) mini.classList.add('visible');
        setTimeout(() => { applyTransform(); renderMinimap(); }, 0);
      }
      Object.values(model.nodes).forEach(renderNode);
      if(settings.legendPosition){
        legendPosition = { ...legendPosition, ...settings.legendPosition };
      }
      if(typeof settings.legendVisible !== 'undefined'){
        if(settings.legendVisible){
          showLegend();
        } else {
          if(legendPanel) legendPanel.style.display = 'none';
          if(btnToggleLegend) btnToggleLegend.textContent = 'Show Legend';
        }
      }
      if(typeof settings.readOnlyMode !== 'undefined'){
        readOnlyMode = settings.readOnlyMode;
        if(btnToggleReadonly){
          btnToggleReadonly.textContent = readOnlyMode ? 'Read Mode' : 'Edit Mode';
        }
        applyReadOnlyButtons();
      }
      drawLines();
    }catch(e){ console.warn('settings load failed', e); }
  }

  // Save UI settings
  function saveSettings() {
    try{
      const settings = {
        globalShape,
        genSpacing,
        showGenLabels,
        showSiblingLines,
        showLineageLines,
        currentTheme,
        nodeSize,
        legendVisible: legendPanel && legendPanel.style.display !== 'none',
        legendPosition: legendPosition,
        readOnlyMode,
        showBigNames,
        showFamilyNames,
        showExtendedLines,
        showLongLines,
        longLinesV2: true,
        minimapVisible
      };
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    }catch(e){ console.warn('settings save failed', e); }
  }

  // --- helper: addChildForSelected exposed for btnAddChild fallback ---
  function addChildForSelected() {
    if(!selectedId) return;

    // Find all partners for the selected node
    const allPartners = model.partners.filter(p => p.includes(selectedId));
    const selectedNode = model.nodes[selectedId];

    if(allPartners.length === 0){
      // No partners - single parent case
      const childId = createNode({ name:'Child', role:'Child', x: selectedNode.x });
      // Add link directly to model (relationship features simplified)
      model.links.push([selectedId, childId]);
      // Recalculate generations after adding relationship
      recalculateGenerations();
      // Update position based on calculated generation
      const childNode = model.nodes[childId];
      childNode.y = genY[childNode.gen] || childNode.y;
      renderNode(childNode);
      selectNode(childId);
      return childId;
    }

    if(allPartners.length === 1){
      // One partner pair - use it
      const [p1, p2] = allPartners[0];
      const partnerId = p1 === selectedId ? p2 : p1;
      const partnerNode = model.nodes[partnerId];
      if(!partnerNode) return;

      const mid = (selectedNode.x + partnerNode.x) / 2;
      const childId = createNode({ name:'Child', role:'Child', x: mid });
      // Add links directly to model (relationship features simplified)
      model.links.push([p1, childId]);
      model.links.push([p2, childId]);
      // Recalculate generations after adding relationship
      recalculateGenerations();
      // Update position based on calculated generation
      const childNode = model.nodes[childId];
      childNode.y = genY[childNode.gen] || childNode.y;
      renderNode(childNode);
      selectNode(childId);
      return childId;
    }

    // Multiple partners - prefer current partners over former
    // Prioritize partners that don't have "former" status
    const currentPartners = allPartners.filter(([p1, p2]) => {
      const partnerId = p1 === selectedId ? p2 : p1;
      const partnerNode = model.nodes[partnerId];
      return partnerNode && !partnerNode.former;
    });

    const pairToUse = currentPartners.length > 0 ? currentPartners[0] : allPartners[0];
    const [p1, p2] = pairToUse;
    const partnerId = p1 === selectedId ? p2 : p1;
    const partnerNode = model.nodes[partnerId];
    if(!partnerNode) return;

    const mid = (selectedNode.x + partnerNode.x) / 2;
    const childGenNumber = Math.min(genY.length - 1, selectedNode.gen + 1);
    const childGen = GEN_TO_DEFAULT_ROLE[childGenNumber] || 'Son';
    const childId = createNode({ name:'Child', role:'Child', gen: childGen, x: mid });
    // Add links directly to model (relationship features simplified)
    model.links.push([p1, childId]);
    model.links.push([p2, childId]);
    selectNode(childId);
    return childId;
  }

  // --- utility: find partner pair ---
  

  // --- role selector with relationship colors ---
  function updateRoleSelector() {
    if(!inpGen) return;

    // Clear existing options
    inpGen.innerHTML = '';

    // Create options from ROLES object
    Object.keys(ROLES).forEach(roleKey => {
      const role = ROLES[roleKey];

      const option = document.createElement('option');
      option.value = roleKey;
      option.textContent = roleKey;
      option.style.color = ROLE_LINE_COLORS[roleKey] || role.color;
      option.style.fontWeight = 'bold';

      inpGen.appendChild(option);
    });
  }

  // --- initial demo/load ---
  loadModel();
  updateRoleSelector(); // Initialize role selector

  // --- COMPARISON HELPERS ---
  function addToComparison(id) {
    if(!compareSelection[0]) compareSelection[0] = id;
    else if(!compareSelection[1]) compareSelection[1] = id;
    else compareSelection[0] = id;
  }

  function updateComparisonDisplay() {
    const wolf1El = document.getElementById('compare-wolf-1');
    const wolf2El = document.getElementById('compare-wolf-2');
    if(!wolf1El || !wolf2El) return;
    
    wolf1El.innerHTML = '';
    wolf2El.innerHTML = '';
    
    const n1 = compareSelection[0] ? model.nodes[compareSelection[0]] : null;
    const n2 = compareSelection[1] ? model.nodes[compareSelection[1]] : null;
    
    if(!n1 && !n2){
      wolf1El.innerHTML = '<p style="color:#999;">Select a wolf to compare</p>';
      wolf2El.innerHTML = '<p style="color:#999;">Select a wolf to compare</p>';
      return;
    }

    if(n1) wolf1El.innerHTML = buildWolfCard(n1);
    if(n2) wolf2El.innerHTML = buildWolfCard(n2);
  }

  function buildWolfCard(n) {
    const age = getNodeAge(n);
    const parents = getParentsFor(n.id);
    const children = model.links.filter(l => l[0] === n.id).length;
    const partner = model.partners.find(p => p.includes(n.id));
    const partnerName = partner ? (model.nodes[partner[0]].id === n.id ? model.nodes[partner[1]].name : model.nodes[partner[0]].name) : 'None';
    
    return `
      <div style="border-bottom:1px solid #ddd;padding-bottom:10px;margin-bottom:10px;">
        <h3 style="margin:0 0 8px 0;">${escapeHtml(n.name)}</h3>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:13px;">
          <div><strong>Gender:</strong> ${escapeHtml(n.gender)}</div>
          <div><strong>Pack:</strong> ${escapeHtml(n.pack || '—')}</div>
          <div><strong>Role:</strong> ${escapeHtml(n.gen)}</div>
          <div><strong>Age:</strong> ${age !== null ? age + ' years' : '—'}</div>
          <div><strong>Parents:</strong> ${parents.length}</div>
          <div><strong>Children:</strong> ${children}</div>
          <div><strong>Partner:</strong> ${escapeHtml(partnerName)}</div>
          <div><strong>Status:</strong> ${n.passed ? 'Passed' : (n.former ? 'Former' : 'Active')}</div>
          <div><strong>Rank:</strong> ${escapeHtml(n.rank || '—')}</div>
          <div><strong>Coat:</strong> ${escapeHtml(n.coat || '—')}</div>
        </div>
        ${n.skills ? `<div style="margin-top:10px;"><strong>Skills:</strong><br>${escapeHtml(n.skills)}</div>` : ''}
        ${n.notes ? `<div style="margin-top:10px;"><strong>Notes:</strong><br>${escapeHtml(n.notes)}</div>` : ''}
      </div>
    `;
  }

  // Load settings (global shape, gen spacing, toggles, theme, node size)
  loadSettings();
  // Apply default theme on first load
  document.body.className = '';
  document.body.classList.add('theme-' + currentTheme);
  // render sibling groups panel after settings/model loaded
  try{ renderSiblingGroupsPanel(); }catch(e){ /* ignore if function missing */ }
  // initialize legend
  updateLegend();
  // Legend visibility is handled by loadSettings()
  // if(legendPanel) legendPanel.style.display = 'block'; // Show by default
  // if(btnToggleLegend) btnToggleLegend.textContent = 'Hide Legend';

  // Initialize welcome banner (the guided tour itself lives in tutorial.js)
  const welcomeBanner = document.getElementById('welcome-banner');
  const btnCloseWelcome = document.getElementById('btn-close-welcome');

  // Show welcome banner for new users (no saved data)
  const hasData = Object.keys(model.nodes).length > 0 || localStorage.getItem(STORAGE_KEY);
  if (!hasData && welcomeBanner) {
    welcomeBanner.style.display = 'block';
  }

  // Close welcome banner
  if (btnCloseWelcome) {
    btnCloseWelcome.addEventListener('click', () => {
      if (welcomeBanner) welcomeBanner.style.display = 'none';
    });
  }

  // --- HEAVEN'S CALL (fate/luck system) ---
  // Weighted categories: rare bad outcomes (Death), common mild ones.
  // weight = relative chance out of the total; lethal:true means accepting
  // the outcome marks the wolf as passed away.
  const FATE_TABLE = [
    {
      key: 'mild', label: 'Mild Illness', badge: 'mild', weight: 50, lethal: false,
      lines: [
        '{name} comes down with a shivering cough that passes within a few days.',
        '{name} picks at their food for a while, tired and achy, but soon perks back up.',
        '{name} limps after a rough tumble on the rocks, favoring a sore paw for a few days.',
        "{name} catches a chill during a cold snap, but the pack's warmth sees them through.",
        '{name} loses their appetite for a few days, resting quietly in the den.'
      ]
    },
    {
      key: 'severe', label: 'Severe Illness', badge: 'severe', weight: 20, lethal: true,
      lines: [
        '{name} falls gravely ill with a wasting sickness that the pack healers cannot name.',
        'A fever takes hold of {name} and will not break, no matter the herbs tried.',
        '{name} is found weak and feverish, their breathing shallow and labored.',
        'An old wound on {name} festers badly, poisoning their blood.'
      ]
    },
    {
      key: 'death', label: 'Death', badge: 'death', weight: 10, lethal: true,
      lines: [
        '{name} does not wake with the dawn; the Heavens have called them home.',
        '{name} is lost to the territory, taken swiftly and without warning.',
        '{name} falls in a skirmish at the border and cannot be saved.',
        'The cold claims {name} in the night, and the pack finds them still at first light.'
      ]
    },
    {
      key: 'pregnancy', label: 'Pregnancy-Related', badge: 'pregnancy', weight: 10, lethal: true,
      femaleOnly: true,
      lines: [
        '{name} loses the litter early, and the grief weighs heavy on the den.',
        'Complications during the birth prove too much, and {name} does not survive the whelping.',
        'The pups are stillborn, and {name} slips away quietly not long after.'
      ]
    },
    {
      key: 'other', label: 'Other', badge: 'other', weight: 10, lethal: false,
      lines: [
        '{name} wanders off during a storm and returns days later, shaken but alive.',
        '{name} is spotted at the far edge of the territory, unsettled and restless to roam.',
        'A dispute over rank leaves {name} with wounded pride and a few scratches.',
        '{name} vanishes for a time, following some scent only they can sense, before returning to the pack.'
      ]
    }
  ];

  function fateGetLivingPool() {
    // Exclude anyone already marked passed away OR who already has a death
    // date recorded, even if the "Passed" checkbox wasn't explicitly ticked
    // (e.g. date entered manually, or data imported without the flag set).
    return Object.values(model.nodes).filter(n => !n.passed && !n.deathDate);
  }

  function fateRenderPoolCount() {
    const el = document.getElementById('fate-pool-count');
    if(!el) return;
    const n = fateGetLivingPool().length;
    el.textContent = n > 0 ? `${n} living wolves eligible` : 'No living wolves in the pack yet';
  }

  function fatePickCategory(candidate) {
    // Build a weighted list, skipping femaleOnly categories when the
    // chosen candidate isn't female so the draw doesn't waste a reroll.
    const pool = FATE_TABLE.filter(c => !c.femaleOnly || candidate.gender === 'female');
    const total = pool.reduce((sum, c) => sum + c.weight, 0);
    let roll = Math.random() * total;
    for(const c of pool){
      if(roll < c.weight) return c;
      roll -= c.weight;
    }
    return pool[pool.length - 1];
  }

  let fatePending = null; // { node, category, text, lethal }

  function fateDraw() {
    const pool = fateGetLivingPool();
    if(pool.length === 0){
      showToast('No living wolves left to call', '🌙');
      return;
    }
    const node = pool[Math.floor(Math.random() * pool.length)];
    const category = fatePickCategory(node);
    const line = category.lines[Math.floor(Math.random() * category.lines.length)];
    const text = line.replace(/\{name\}/g, node.name || 'This wolf');
    fatePending = { node, category, text, lethal: category.lethal };
    fateRenderResult();
  }

  function fateRenderResult() {
    const panel = document.getElementById('fate-result');
    if(!panel || !fatePending) return;
    const { node, category, text, lethal } = fatePending;

    const badgeEl = document.getElementById('fate-result-category');
    badgeEl.textContent = category.label;
    badgeEl.className = 'fate-badge ' + category.badge;

    document.getElementById('fate-result-name').textContent = node.name || 'Unnamed Wolf';
    document.getElementById('fate-result-text').textContent = text;

    const imgEl = document.getElementById('fate-result-img');
    if(node.img){
      imgEl.src = node.img;
      imgEl.style.display = '';
    } else {
      imgEl.style.display = 'none';
    }

    // Only lethal outcomes get the "accept" (mark passed away) button;
    // non-lethal ones only offer to note it or dismiss.
    const confirmBtn = document.getElementById('fate-confirm-btn');
    confirmBtn.style.display = lethal ? '' : 'none';

    panel.classList.remove('hidden');
  }

  function fateHideResult() {
    const panel = document.getElementById('fate-result');
    if(panel) panel.classList.add('hidden');
    fatePending = null;
  }

  function fateLogEntry(node, category, text, applied) {
    model.fateLog.unshift({
      nodeId: node.id,
      name: node.name || 'Unnamed Wolf',
      category: category.label,
      badge: category.badge,
      text,
      applied, // true = status was changed, false = noted only
      date: new Date().toISOString().slice(0,10)
    });
    if(model.fateLog.length > 100) model.fateLog.length = 100; // cap the log
  }

  function fateRenderLog() {
    const logEl = document.getElementById('fate-log');
    if(!logEl) return;
    if(!model.fateLog || model.fateLog.length === 0){
      logEl.innerHTML = '<div class="fate-log-empty">No fates have been called yet.</div>';
      return;
    }
    logEl.innerHTML = model.fateLog.map(entry => `
      <div class="fate-log-item">
        <span class="fate-badge ${escapeHtml(entry.badge)}">${escapeHtml(entry.category)}</span>
        <strong style="margin-left:6px;">${escapeHtml(entry.name)}</strong>
        ${entry.applied ? '' : ' <em style="color:var(--text-secondary);">(spared)</em>'}
        <div>${escapeHtml(entry.text)}</div>
        <div class="fate-log-meta">${escapeHtml(entry.date)}</div>
      </div>
    `).join('');
  }

  function fateConfirmOutcome() {
    if(!fatePending) return;
    const { node, category, text, lethal } = fatePending;
    if(lethal){
      node.passed = true;
      if(!node.deathDate) node.deathDate = new Date().toISOString().slice(0,10);
      node.notes = (node.notes ? node.notes + '\n' : '') + `Heaven's Call: ${text}`;
      renderNode(node);
    }
    fateLogEntry(node, category, text, lethal);
    saveModel();
    fateRenderLog();
    fateRenderPoolCount();
    fateHideResult();
    showToast(lethal ? `${node.name || 'The wolf'} has gone to the Heavens` : 'Outcome recorded', lethal ? '🌙' : '📜');
  }

  function fateNoteOutcome() {
    // Non-lethal (or spared) outcome: log it and add a note to the wolf's
    // record, but never change their living/passed status.
    if(!fatePending) return;
    const { node, category, text } = fatePending;
    node.notes = (node.notes ? node.notes + '\n' : '') + `Heaven's Call (spared): ${text}`;
    fateLogEntry(node, category, text, false);
    saveModel();
    fateRenderLog();
    fateHideResult();
    showToast(`${node.name || 'The wolf'} was spared`, '📜');
  }

  function fateDismissOutcome() {
    fateHideResult();
  }

  const fateDrawBtn = document.getElementById('fate-draw-btn');
  if(fateDrawBtn) fateDrawBtn.addEventListener('click', fateDraw);
  const fateConfirmBtn = document.getElementById('fate-confirm-btn');
  if(fateConfirmBtn) fateConfirmBtn.addEventListener('click', () => {
    if(!fatePending) return;
    customConfirm(
      fatePending.node.name
        ? `Mark ${fatePending.node.name} as passed away? This updates their status in the tree.`
        : 'Mark this wolf as passed away? This updates their status in the tree.',
      fateConfirmOutcome
    );
  });
  const fateNoteBtn = document.getElementById('fate-note-btn');
  if(fateNoteBtn) fateNoteBtn.addEventListener('click', fateNoteOutcome);
  const fateDismissBtn = document.getElementById('fate-dismiss-btn');
  if(fateDismissBtn) fateDismissBtn.addEventListener('click', fateDismissOutcome);

  // Shared family between two wolves on the tree, for the Rank Helper (rank.js)
  window.wpTreeWolves = () => {
    const nameOf = i => String(model.nodes[i].name || 'Unnamed').trim();
    return Object.keys(model.nodes).map(i => {
      const n = model.nodes[i], age = getNodeAge(n);
      const parents = model.links.filter(l => l[1] === i && model.nodes[l[0]]).map(l => nameOf(l[0]));
      return {
        tree: i,
        id: (String(n.profileLink || '').match(/^\s*(\d+)\s*$|[?&]id=(\d+)/) || []).slice(1).find(Boolean) || i,
        name: nameOf(i),
        sex: n.gender === 'male' || n.gender === 'female' ? n.gender : '',
        age: typeof age === 'number' && isFinite(age) ? age : null,
        dead: !!(n.passed || n.deathDate),
        rank: n.rank || '', talent: n.skills || '',
        sire: parents[0] || '', dam: parents[1] || ''
      };
    });
  };
  window.wpTreeCOI = (a, b) => {
    const bare = s => String(s || '').replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    const find = w => w.tree && model.nodes[w.tree] ? w.tree : Object.keys(model.nodes).find(i => {
      const n = model.nodes[i];
      return (String(n.profileLink || '').match(/(?:^|[?&]id=)(\d+)(?:$|&)/) || [])[1] === w.id || bare(n.name) === bare(w.name);
    });
    const x = find(a), y = find(b);
    return x && y ? computeCOI(x, y) : null;
  };

  // --- PAGE NAVIGATION ---
  function switchPage(pageName) {
    document.querySelectorAll('[id$="-page"]').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.nav-link').forEach(el => el.classList.remove('active'));
    
    if(pageName === 'tree'){
      document.getElementById('main').style.display = 'flex';
      document.querySelectorAll('[id$="-page"]').forEach(el => el.style.display = 'none');
      document.querySelector('[data-page="tree"]').classList.add('active');
    } else {
      document.getElementById('main').style.display = 'none';
      document.querySelectorAll('.content-page').forEach(el => el.style.display = 'none');
      const pageEl = document.getElementById(pageName + '-page');
      if(pageEl) pageEl.style.display = 'flex';
      document.querySelector(`[data-page="${pageName}"]`).classList.add('active');
      
      // Update page-specific content
      if(pageName === 'stats') updateStatsPage();
      if(pageName === 'achievements') updateAchievementsPage();
      if(pageName === 'matchmaking') updateMatchmakingPoolCount();
      if(pageName === 'fate'){ fateRenderPoolCount(); fateRenderLog(); fateHideResult(); }
    }
  }


  
  // Update pack statistics
  function updateStatsPage() {
    const totalWolves = Object.keys(model.nodes).length;
    const genCounts = {};
    let oldestGen = 0;
    
    Object.values(model.nodes).forEach(n => {
      const genNum = wolfGen(n.id).num;
      if(genNum === null) return;
      genCounts[genNum] = (genCounts[genNum] || 0) + 1;
      if(genNum > oldestGen) oldestGen = genNum;
    });
    
    const maleCount = Object.values(model.nodes).filter(n => n.gender === 'male').length;
    const femaleCount = Object.values(model.nodes).filter(n => n.gender === 'female').length;
    const otherCount = Object.values(model.nodes).filter(n => n.gender === 'other').length;
    
    const largestGen = Object.entries(genCounts).sort((a,b) => b[1] - a[1])[0];
    byId('stat-total-wolves').textContent = totalWolves;
    byId('stat-largest-gen').textContent = largestGen ? `Gen ${largestGen[0]} (${largestGen[1]})` : '—';
    byId('stat-oldest-lineage').textContent = oldestGen;
    byId('stat-male-count').textContent = maleCount;
    byId('stat-female-count').textContent = femaleCount;
    byId('stat-other-count').textContent = otherCount;
  }

  // Update achievements
  function updateAchievementsPage() {
    const listEl = document.getElementById('achievements-list');
    listEl.innerHTML = '';
    
    const totalWolves = Object.keys(model.nodes).length;
    const achievements = [
      { name: 'First Wolf', req: 1, desc: 'Create your first wolf' },
      { name: '10 Wolves', req: 10, desc: 'Build a pack of 10' },
      { name: '25 Wolves', req: 25, desc: 'Reach 25 wolves' },
      { name: '50 Wolves', req: 50, desc: 'Achieve 50 wolves!' },
      { name: '100 Wolves', req: 100, desc: 'Epic: 100 wolves!' },
      { name: '10 Generations', req: 10, desc: '10 Gen lineage', isGen: true },
    ];
    
    achievements.forEach(ach => {
      const unlocked = ach.isGen ?
        Math.max(0, ...Object.keys(model.nodes).map(id => wolfGen(id).num || 0)) >= ach.req :
        totalWolves >= ach.req;
      const card = document.createElement('div');
      card.style.cssText = `
        border:1px solid ${unlocked ? '#ffd700' : '#ddd'};
        border-radius:8px;
        padding:12px;
        text-align:center;
        background:${unlocked ? '#fffacd' : '#f9f9f9'};
        opacity:${unlocked ? '1' : '0.6'};
        color:#222;
      `;
      card.innerHTML = `
        <div style="font-size:24px;margin-bottom:6px;">${unlocked ? '⭐' : '🔒'}</div>
        <h4 style="margin:0 0 4px 0;">${ach.name}</h4>
        <p style="font-size:12px; margin:0; color:#666;">${ach.desc}</p>
      `;
      listEl.appendChild(card);
    });
  }

  // --- MATCH MAKING ---
  // Ranks every male/female pair of living wolves by how closely related they
  // are (the same figure Compare Mode shows), then by their stats.
  const mmPillState = { unpaired: false, nopups: false, rarity: false, vitals: false };
  const mmPills = document.querySelectorAll('.mm-pill');
  const mmRarityWrap = byId('mm-rarity-wrap');
  const mmVitalsWrap = byId('mm-vitals-wrap');
  const mmMinRarity = byId('mm-min-rarity');
  const mmMinVitals = byId('mm-min-vitals');
  const mmMinAge = byId('mm-min-age');
  const mmMaxCoi = byId('mm-max-coi');
  const mmSort = byId('mm-sort');
  const mmOrder = byId('mm-order');
  const mmWolf = byId('mm-wolf');
  const mmPoolCount = byId('mm-pool-count');
  const mmResult = byId('mm-result');
  let mmView = 'best';

  function totalVitals(n) {
    return (n.vitalFlood || 0) + (n.vitalEarthquake || 0) + (n.vitalHurricane || 0) + (n.vitalBlizzard || 0);
  }

  function mmSyncPillUI() {
    mmPills.forEach(p => p.classList.toggle('active', !!mmPillState[p.dataset.mm]));
    if(mmRarityWrap) mmRarityWrap.style.display = mmPillState.rarity ? 'flex' : 'none';
    if(mmVitalsWrap) mmVitalsWrap.style.display = mmPillState.vitals ? 'flex' : 'none';
  }

  function mmEligiblePool() {
    const minRarity = mmPillState.rarity ? (parseFloat(mmMinRarity?.value) || 0) : null;
    const minVitals = mmPillState.vitals ? (parseFloat(mmMinVitals?.value) || 0) : null;
    const minAge = parseFloat(mmMinAge?.value) || 0;
    const hasPartner = id => model.partners.some(p => p.includes(id));
    return Object.values(model.nodes).filter(n => {
      // Name-only cards are left out: nothing says they are alive
      if(n.passed || n.placeholder) return false;
      if(n.gender !== 'male' && n.gender !== 'female') return false;
      const age = getNodeAge(n);
      if(age !== null && age < minAge) return false;
      if(mmPillState.unpaired && hasPartner(n.id)) return false;
      // Pups linked in the tree, or counted on the wolf's WolfPlay page
      if(mmPillState.nopups && (model.links.some(l => l[0] === n.id) || /Offspring count:\s*[1-9]/i.test(n.notes || ''))) return false;
      if(minRarity !== null && !(n.rarity >= minRarity)) return false;
      if(minVitals !== null && totalVitals(n) < minVitals) return false;
      return true;
    });
  }

  function updateMatchmakingPoolCount() {
    if(!mmPoolCount) return;
    const pool = mmEligiblePool();
    const males = pool.filter(n => n.gender === 'male').length;
    mmPoolCount.textContent = `${males} male${males === 1 ? '' : 's'} and ${pool.length - males} female${pool.length - males === 1 ? '' : 's'} can be matched`;
    if(mmWolf){
      const chosen = mmWolf.value;
      const sorted = pool.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true }));
      mmWolf.innerHTML = '<option value="">Find a mate for&hellip;</option>' + sorted.map(n =>
        `<option value="${escapeHtml(n.id)}">${escapeHtml(n.name || 'Unnamed')} ${n.gender === 'female' ? '♀' : '♂'}</option>`).join('');
      mmWolf.value = pool.some(n => n.id === chosen) ? chosen : '';
    }
  }

  function mmLimit() { const v = parseFloat(mmMaxCoi?.value); return Number.isFinite(v) ? v : 0.03125; }

  function mmGeneration(n) {
    const noted = String(n.notes || '').match(/Generation:\s*(\d+)/i);
    return noted ? parseInt(noted[1], 10) : (parseInt(genText(n.id), 10) || 0);
  }
  // The figure being sorted on, for one wolf
  function mmValue(n) {
    const by = mmSort?.value;
    if(by === 'age') return getNodeAge(n) || 0;
    if(by === 'generation') return mmGeneration(n);
    if(by === 'vitals') return totalVitals(n);
    if(by === 'talents') return n.talents || 0;
    return n.rarity || 0;
  }
  // 1 for low to high, -1 for high to low
  function mmDirection() { return mmOrder?.value === 'asc' ? 1 : -1; }
  function mmScore(a, b) { return mmValue(a) + mmValue(b); }
  const mmByScore = (x, y) => (x.score - y.score) * mmDirection() || x.coi - y.coi;

  function mmPairs(pool) {
    const pairs = [];
    pool.filter(n => n.gender === 'male').forEach(m => {
      pool.filter(n => n.gender === 'female').forEach(f => {
        pairs.push({ m, f, coi: computeCOI(m.id, f.id) || 0, score: mmScore(m, f) });
      });
    });
    // Least related first, so the plan always prefers distant wolves
    return pairs.sort((x, y) => x.coi - y.coi || (x.score - y.score) * mmDirection());
  }

  // As many pairs as possible with each wolf used once, closest family last
  function mmPlan(pairs) {
    const allowed = pairs.filter(p => p.coi <= mmLimit());
    const taken = new Map();   // female id -> pair
    const byMale = new Map();
    allowed.forEach(p => { if(!byMale.has(p.m.id)) byMale.set(p.m.id, []); byMale.get(p.m.id).push(p); });
    const place = (maleId, seen) => byMale.get(maleId).some(p => {
      if(seen.has(p.f.id)) return false;
      seen.add(p.f.id);
      if(taken.has(p.f.id) && !place(taken.get(p.f.id).m.id, seen)) return false;
      taken.set(p.f.id, p);
      return true;
    });
    Array.from(byMale.keys()).forEach(id => place(id, new Set()));
    return Array.from(taken.values()).sort(mmByScore);
  }

  function mmCard(n) {
    const img = n.img ? `<img src="${escapeHtml(n.img)}" alt="">` : '<span class="mm-noimg"></span>';
    const age = getNodeAge(n);
    const facts = [age !== null ? 'Age ' + age : '', mmGeneration(n) ? 'Gen ' + mmGeneration(n) : '', n.rarity >= 0 ? 'Rarity ' + n.rarity : '',
      n.talents >= 0 ? 'Talents ' + n.talents : '', totalVitals(n) ? 'Vitals ' + totalVitals(n) : ''].filter(Boolean);
    return `<div class="mm-wolf">${img}<div><strong>${escapeHtml(n.name || 'Unnamed')} ${n.gender === 'female' ? '♀' : '♂'}</strong>
      <span>${escapeHtml(facts.join(' · '))}</span></div></div>`;
  }

  function mmRow(p) {
    const tier = coiTier(p.coi);
    const relation = computeRelationship(p.m.id, p.f.id);
    const words = p.coi > 0 ? `${relation} · ${(p.coi * 100).toFixed(1)}% shared` : 'Not related';
    const unsure = [p.m, p.f].filter(n => !hasRecordedParents(n.id));
    const mates = model.partners.some(x => x.includes(p.m.id) && x.includes(p.f.id));
    return `<div class="mm-row">
      ${mmCard(p.m)}<span class="mm-heart">💕</span>${mmCard(p.f)}
      <div class="mm-side">
        <span class="mm-badge" style="background:${tier.bg};color:${tier.color};">${escapeHtml(words)}</span>
        ${unsure.length ? `<span class="mm-warn">⚠ No parents recorded for ${escapeHtml(unsure.map(n => n.name).join(' and '))}</span>` : ''}
        ${mates ? '<span class="mm-warn">Already mates</span>' : `<button data-pair="${escapeHtml(p.m.id)}|${escapeHtml(p.f.id)}">🔗 Pair</button>`}
      </div></div>`;
  }

  function mmShow(view) {
    if(!mmResult) return;
    mmView = view || mmView;
    updateMatchmakingPoolCount();
    const pool = mmEligiblePool();
    const pairs = mmPairs(pool);
    const note = text => `<div class="mm-note">${text}</div>`;
    if(!pairs.length){ mmResult.innerHTML = note('There is no male and female to match. Loosen the filters.'); return; }

    if(mmView === 'wolf'){
      const wolf = model.nodes[mmWolf.value];
      if(!wolf){ mmView = 'best'; return mmShow(); }
      const own = pairs.filter(p => p.m.id === wolf.id || p.f.id === wolf.id);
      const partner = p => p.m.id === wolf.id ? p.f : p.m;
      const good = own.filter(p => p.coi <= mmLimit())
        .sort((x, y) => (mmValue(partner(x)) - mmValue(partner(y))) * mmDirection() || x.coi - y.coi);
      mmResult.innerHTML = `<h3>Mates for ${escapeHtml(wolf.name)}</h3>`
        + (good.length ? good.slice(0, 10).map(mmRow).join('')
          : note('Every choice is closer family than your limit. The least related are below.') + own.slice(0, 5).map(mmRow).join(''));
      return;
    }

    if(mmView === 'random'){
      const good = pairs.filter(p => p.coi <= mmLimit());
      mmResult.innerHTML = good.length ? mmRow(good[Math.floor(Math.random() * good.length)])
        : note('No pair is within your relatedness limit.');
      return;
    }

    const plan = mmPlan(pairs);
    const used = new Set(plan.flatMap(p => [p.m.id, p.f.id]));
    const left = pool.filter(n => !used.has(n.id));
    mmResult.innerHTML = (plan.length ? `<h3>${plan.length} suggested pair${plan.length === 1 ? '' : 's'}, each wolf used once</h3>` + plan.map(mmRow).join('')
        : note('No pair is within your relatedness limit.'))
      + (left.length ? note(`<strong>Left over (${left.length}):</strong> ${left.map(n => escapeHtml(n.name) + (n.gender === 'female' ? ' ♀' : ' ♂')).join(', ')}. A new wolf from outside your family would help.`) : '');
  }

  mmPills.forEach(p => p.addEventListener('click', () => {
    mmPillState[p.dataset.mm] = !mmPillState[p.dataset.mm];
    mmSyncPillUI();
    mmShow();
  }));
  [mmMinRarity, mmMinVitals, mmMinAge, mmMaxCoi, mmSort, mmOrder].forEach(el => { if(el) el.addEventListener('change', () => mmShow()); });
  mmSyncPillUI();

  byId('btn-mm-best')?.addEventListener('click', () => { mmWolf.value = ''; mmShow('best'); });
  byId('btn-mm-roll')?.addEventListener('click', () => { mmWolf.value = ''; mmShow('random'); });
  mmWolf?.addEventListener('change', () => mmShow(mmWolf.value ? 'wolf' : 'best'));
  mmResult?.addEventListener('click', e => {
    const button = e.target.closest('button[data-pair]');
    if(!button) return;
    if(readOnlyMode){ customAlert('Switch to Edit Mode first.'); return; }
    const [a, b] = button.dataset.pair.split('|');
    linkPartnersManual(a, b);
    showToast('Linked as mates', '🔗');
    button.replaceWith(Object.assign(document.createElement('span'), { className: 'mm-warn', textContent: 'Already mates' }));
  });

  // Navigation event listeners
  document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      switchPage(link.dataset.page);
    });
  });

  // --- RELATIONSHIP COMPARISON ENGINE ---

  // Turns a profile link into an address that is safe to open: a wolf ID, or an
  // http/https address. Anything else (such as "javascript:...") gives ''.
  function safeProfileUrl(link){
    const value = String(link || '').trim();
    if(/^\d+$/.test(value)) return `https://wolfplaygame.com/wolf.php?id=${value}`;
    if(/^https?:\/\//i.test(value)) return value;
    if(/^(www\.)?wolfplaygame\.com\//i.test(value)) return 'https://' + value;
    return '';
  }

  function escapeHtml(str){
    if(str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function ordinal(n){
    const s = ['th','st','nd','rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  // BFS upward through parent links. Returns Map(ancestorId -> generations-above-id),
  // including id itself at distance 0.
  function getAncestorMap(id){
    const dist = new Map();
    dist.set(id, 0);
    let frontier = [id];
    let d = 0;
    while(frontier.length && d < 12){
      d++;
      const next = [];
      frontier.forEach(cur => {
        getParentsFor(cur).forEach(p => {
          if(!dist.has(p)){
            dist.set(p, d);
            next.push(p);
          }
        });
      });
      frontier = next;
    }
    return dist;
  }

  // BFS downward through child links. Returns Map(descendantId -> generations-below-id).
  // Mirrors getAncestorMap but walks forward; id itself is NOT included.
  function getDescendantMap(id){
    const dist = new Map();
    let frontier = [id];
    let d = 0;
    const visited = new Set([id]);
    while(frontier.length && d < 12){
      d++;
      const next = [];
      frontier.forEach(cur => {
        model.links.filter(l => l[0] === cur).map(l => l[1]).forEach(c => {
          if(!visited.has(c)){
            visited.add(c);
            dist.set(c, d);
            next.push(c);
          }
        });
      });
      frontier = next;
    }
    return dist;
  }

  // Small tree showing how the compared wolves connect: only the family
  // between them and the ancestors they share, drawn like the main tree.
  function buildCompareDiagram(ids){
    const parentsOf = id => getParentsFor(id).filter(p => model.nodes[p]).slice(0, 2);
    const upFrom = id => {
      const found = new Set([id]);
      found.forEach(one => parentsOf(one).forEach(p => found.add(p)));
      return found;
    };
    const lines = ids.map(upFrom);
    const everyone = new Set(lines.flatMap(set => [...set]));
    const shared = new Set([...everyone].filter(x => lines.filter(set => set.has(x)).length > 1));
    if(!shared.size) return '<p class="cd-empty">These wolves share no family in your tree.</p>';

    const keep = new Set(ids);
    everyone.forEach(x => { if([...upFrom(x)].some(y => shared.has(y))) keep.add(x); });
    // show both parents of a pup when one of them is part of the story
    [...keep].forEach(child => {
      const parents = parentsOf(child);
      if(parents.some(p => keep.has(p))) parents.forEach(p => keep.add(p));
    });

    // rows: each wolf sits below its parents
    const row = new Map();
    const rowOf = id => {
      if(!row.has(id)){
        row.set(id, 0);
        row.set(id, Math.max(0, ...parentsOf(id).filter(p => keep.has(p)).map(p => rowOf(p) + 1)));
      }
      return row.get(id);
    };
    keep.forEach(rowOf);
    const childrenOf = id => [...keep].filter(c => parentsOf(c).includes(id));
    // wolves who married in sit just above their pups, not at the very top
    keep.forEach(id => {
      const kids = childrenOf(id);
      if(kids.length && !parentsOf(id).some(p => keep.has(p))) row.set(id, Math.min(...kids.map(k => row.get(k))) - 1);
    });

    // one family = one set of parents and their pups
    const families = new Map();
    keep.forEach(child => {
      const parents = parentsOf(child).filter(p => keep.has(p)).sort();
      if(!parents.length) return;
      const key = parents.join('|');
      if(!families.has(key)) families.set(key, { parents, kids: [] });
      families.get(key).kids.push(child);
    });

    // order each row so lines cross as little as possible, mates side by side
    const rows = [];
    keep.forEach(id => (rows[row.get(id)] = rows[row.get(id)] || []).push(id));
    const colW = 132, rowH = 150, r = 28, top = 40;
    const x = new Map();
    const width = Math.max(360, Math.max(...rows.map(list => (list || []).length)) * colW + 40);
    const place = list => {
      const start = (width - list.length * colW) / 2 + colW / 2;
      list.forEach((id, i) => x.set(id, start + i * colW));
    };
    rows.forEach(list => { if(list) place(list); });
    const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
    for(let sweep = 0; sweep < 8; sweep++){
      const order = rows.map((list, i) => i);
      if(sweep % 2) order.reverse();
      order.forEach(i => {
        const list = rows[i];
        if(!list) return;
        const blocks = [], taken = new Set();
        list.forEach(id => {
          if(taken.has(id)) return;
          const block = [id];
          taken.add(id);
          families.forEach(f => {
            if(f.parents.includes(id)) f.parents.forEach(m => {
              if(!taken.has(m) && list.includes(m)){ block.push(m); taken.add(m); }
            });
          });
          blocks.push(block);
        });
        const weight = block => {
          const near = block.flatMap(id => (sweep % 2 ? childrenOf(id) : parentsOf(id)).filter(n => keep.has(n)).map(n => x.get(n)));
          return near.length ? mean(near) : mean(block.map(id => x.get(id)));
        };
        blocks.sort((a, b) => weight(a) - weight(b));
        rows[i] = blocks.flat();
        place(rows[i]);
      });
    }

    const y = id => top + row.get(id) * rowH;
    const height = top + (rows.length - 1) * rowH + r + 40;
    const colours = ['#2e8bd8', '#d6455d', '#2e9e44', '#8e44ad', '#d27d00', '#0f9d9a', '#b0498f', '#6b7a1f'];
    let svg = `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`;
    const used = [];
    [...families.values()].forEach((f, i) => {
      const colour = colours[i % colours.length];
      const kidRow = Math.min(...f.kids.map(k => row.get(k)));
      used[kidRow] = (used[kidRow] || 0) + 1;
      const barY = top + kidRow * rowH - r - 14 - ((used[kidRow] - 1) % 4) * 8;
      const xs = [...f.parents, ...f.kids].map(id => x.get(id));
      let path = `M ${Math.min(...xs)} ${barY} H ${Math.max(...xs)}`;
      f.parents.forEach(id => path += ` M ${x.get(id)} ${y(id) + r + 24} V ${barY}`);
      f.kids.forEach(id => path += ` M ${x.get(id)} ${barY} V ${y(id) - r}`);
      svg += `<path d="${path}" fill="none" stroke="${colour}" stroke-width="2" stroke-linejoin="round"/>`;
    });
    [...keep].forEach((id, i) => {
      const n = model.nodes[id];
      const cx = x.get(id), cy = y(id);
      const name = n.name || 'Unnamed';
      svg += `<g class="cd-node ${ids.includes(id) ? 'cd-compared' : 'cd-ancestor'}"><title>${escapeHtml(name)}</title>`
        + `<circle cx="${cx}" cy="${cy}" r="${r}"/>`;
      if(n.img){
        svg += `<clipPath id="cd-clip-${i}"><circle cx="${cx}" cy="${cy}" r="${r - 2}"/></clipPath>`
          + `<image href="${escapeHtml(n.img)}" x="${cx - r}" y="${cy - r}" width="${r * 2}" height="${r * 2}" preserveAspectRatio="xMidYMid slice" clip-path="url(#cd-clip-${i})"${n.passed ? ' style="filter:grayscale(1)"' : ''}/>`;
      }
      svg += `<circle class="cd-ring" cx="${cx}" cy="${cy}" r="${r}"/>`
        + `<text x="${cx}" y="${cy + r + 16}">${escapeHtml(name.length > 20 ? name.slice(0, 19) + '…' : name)}</text></g>`;
    });
    return svg + '</svg><p class="cd-key">Thick blue ring: the wolves you are comparing. Each line colour is one family.</p>';
  }

  // For 3+ wolves: which pair is the closest blood relation and which is
  // the most distant, so the matrix has a headline instead of being a
  // wall of percentages the user has to scan themselves.
  function buildMostRelatedCallout(ids){
    if(ids.length < 3) return '';
    let closest = null, farthest = null;
    for(let i=0;i<ids.length;i++){
      for(let j=i+1;j<ids.length;j++){
        const coi = computeCOI(ids[i], ids[j]);
        const pair = { a: ids[i], b: ids[j], coi: coi || 0 };
        if(!closest || pair.coi > closest.coi) closest = pair;
        if(!farthest || pair.coi < farthest.coi) farthest = pair;
      }
    }
    if(!closest) return '';
    const nameOf = id => escapeHtml(model.nodes[id].name || 'Unnamed');
    const closestTier = coiTier(closest.coi);
    const chip = (title, pair, tier) => `
      <div class="compare-callout-chip" style="background:${tier.bg};color:${tier.color};">
        <strong>${title}</strong>${nameOf(pair.a)} &amp; ${nameOf(pair.b)} — ${(pair.coi*100).toFixed(2)}% est. COI
      </div>`;
    let html = chip('Most closely related: ', closest, closestTier);
    if(farthest && farthest !== closest && farthest.coi !== closest.coi){
      html += chip('Most distantly related: ', farthest, coiTier(farthest.coi));
    }
    return html;
  }

  // Counts every ancestral path from `id` upward, grouped by generation
  // distance. Returns Map(ancestorId -> Map(distance -> pathCount)). The wolf
  // itself is included at distance 0 so parent/child pairs are handled.
  function getPathCounts(id, maxDepth = 12) {
    const paths = new Map();
    const addPath = (node, d, count) => {
      if (!paths.has(node)) paths.set(node, new Map());
      const byDist = paths.get(node);
      byDist.set(d, (byDist.get(d) || 0) + count);
    };
    addPath(id, 0, 1);
    let level = new Map([[id, 1]]);
    for (let d = 1; d <= maxDepth && level.size; d++) {
      const next = new Map();
      level.forEach((count, node) => {
        getParentsFor(node).forEach(p => {
          next.set(p, (next.get(p) || 0) + count);
          addPath(p, d, count);
        });
      });
      level = next;
    }
    return paths;
  }

  // Estimated Coefficient of Inbreeding for pups of idA and idB: their
  // kinship, worked out parent by parent so a shared line is only counted once.
  // Returns a 0..1 fraction, or null if idA === idB. Unrecorded parents count
  // as unrelated.
  function computeCOI(idA, idB) {
    if (!idA || !idB || idA === idB) return null;
    const depths = new Map(), memo = new Map();
    const parents = id => getParentsFor(id).slice(0, 2);
    // How many generations are recorded above a wolf
    const depth = id => {
      if(depths.has(id)) return depths.get(id);
      depths.set(id, 0);
      const d = parents(id).reduce((most, p) => Math.max(most, depth(p) + 1), 0);
      depths.set(id, d);
      return d;
    };
    const kinship = (a, b) => {
      if(a === b){ const [s, m] = parents(a); return 0.5 * (1 + (s && m ? kinship(s, m) : 0)); }
      // Step up from the deeper wolf, which cannot be the other's ancestor
      if(depth(a) < depth(b)) [a, b] = [b, a];
      const key = a + '|' + b;
      if(memo.has(key)) return memo.get(key);
      memo.set(key, 0);
      const value = parents(a).reduce((sum, p) => sum + 0.5 * kinship(p, b), 0);
      memo.set(key, value);
      return value;
    };
    return Math.min(kinship(idA, idB), 1);
  }

  // True if this wolf has at least one recorded parent link. A wolf with no
  // parents may be a founder or may be missing data, so the UI should say so
  // rather than presenting a 0% result as definitive.
  function hasRecordedParents(id) {
    return getParentsFor(id).length > 0;
  }

  // Maps a COI fraction to a human-readable risk tier for display/coloring.
  function coiTier(coi){
    if(coi === null || coi === undefined) return { label: 'N/A', color: '#888', bg: '#f0f0f0' };
    if(coi <= 0)          return { label: 'None',          color: '#2e7d32', bg: '#e8f5e9' };
    if(coi < 0.03125)     return { label: 'Slight',         color: '#558b2f', bg: '#f1f8e9' };
    if(coi < 0.0625)      return { label: 'Low-Moderate',   color: '#a98307', bg: '#fff8e1' };
    if(coi < 0.125)       return { label: 'Moderate',       color: '#ef6c00', bg: '#fff3e0' };
    if(coi < 0.25)        return { label: 'High',           color: '#d84315', bg: '#fbe9e7' };
    return                       { label: 'Very High',      color: '#c62828', bg: '#ffebee' };
  }

  // Ancestors shared by EVERY wolf in `ids` (not counting the compared
  // wolves themselves), each with its generational distance from every
  // individual it's being compared against.
  function computeSharedAncestors(ids){
    const idSet = new Set(ids);
    const maps = ids.map(id => getAncestorMap(id));
    const candidateIds = Array.from(maps[0].keys()).filter(k => k !== ids[0] && !idSet.has(k));
    const shared = candidateIds.filter(k => maps.every(m => m.has(k)));
    return shared.map(ancId => ({
      id: ancId,
      name: (model.nodes[ancId] && model.nodes[ancId].name) || 'Unknown',
      distances: ids.map((id, i) => maps[i].get(ancId))
    }));
  }

  // Same idea, walking forward: descendants common to every wolf in `ids`
  // (e.g. two founders who already share grandchildren through separate
  // litters). Rare, but worth surfacing since it also affects COI of any
  // future pairing among their shared descendants' lines.
  function computeSharedDescendants(ids){
    const idSet = new Set(ids);
    const maps = ids.map(id => getDescendantMap(id));
    const candidateIds = Array.from(maps[0].keys()).filter(k => !idSet.has(k));
    const shared = candidateIds.filter(k => maps.every(m => m.has(k)));
    return shared.map(descId => ({
      id: descId,
      name: (model.nodes[descId] && model.nodes[descId].name) || 'Unknown',
      distances: ids.map((id, i) => maps[i].get(descId))
    }));
  }

  // Topmost known ancestor of a wolf, found by climbing through the first
  // recorded parent at each generation. Used purely as a rough "family
  // branch" label/grouping for the compare cards — not a claim about
  // which parent line is more important.
  function getBranchRoot(id){
    let cur = id, depth = 0, seen = new Set([id]);
    while(depth < 20){
      const parents = getParentsFor(cur);
      if(!parents.length || seen.has(parents[0])) break;
      cur = parents[0];
      seen.add(cur);
      depth++;
    }
    return cur;
  }

  // Centers the canvas on a single node at the current zoom level, used by
  // the compare panel's "Open in Inspector" button so jumping to a wolf
  // from a multi-wolf comparison doesn't leave you hunting for it.
  function centerOnNode(id){
    const n = model.nodes[id];
    if(!n || !canvasWrap) return;
    const nodeW = 150, nodeH = 170;
    const wrapRect = canvasWrap.getBoundingClientRect();
    panX = wrapRect.width / 2 - ((n.x || 0) + nodeW / 2) * scale;
    panY = wrapRect.height / 2 - ((n.y || 0) + nodeH / 2) * scale;
    applyTransform();
    drawLines();
    if(minimapVisible) updateMinimapViewport();
  }

  // Works out how two wolves are related using blood links, partner links,
  // explicit tagged relationships, and sibling groups. Returns a plain-English label.
  function computeRelationship(idA, idB){
    if(idA === idB) return 'Same wolf';
    const nodeA = model.nodes[idA], nodeB = model.nodes[idB];
    if(!nodeA || !nodeB) return 'Unknown';

    const isPartner = model.partners.some(p => p.includes(idA) && p.includes(idB));
    const parentsA = getParentsFor(idA);
    const parentsB = getParentsFor(idB);
    const ancA = getAncestorMap(idA);
    const ancB = getAncestorMap(idB);

    // Direct line (B is an ancestor of A, or vice versa)
    if(ancA.has(idB) && ancA.get(idB) > 0){
      const d = ancA.get(idB);
      const label = d === 1 ? 'Parent' : d === 2 ? 'Grandparent' : d === 3 ? 'Great-Grandparent' : `Ancestor (${d} generations up)`;
      return `${nodeB.name} is ${nodeA.name}'s ${label}`;
    }
    if(ancB.has(idA) && ancB.get(idA) > 0){
      const d = ancB.get(idA);
      const label = d === 1 ? 'Child' : d === 2 ? 'Grandchild' : d === 3 ? 'Great-Grandchild' : `Descendant (${d} generations down)`;
      return `${nodeB.name} is ${nodeA.name}'s ${label}`;
    }

    // Nearest common ancestor
    let best = null;
    ancA.forEach((da, anc) => {
      if(da === 0) return;
      if(ancB.has(anc)){
        const db = ancB.get(anc);
        if(db > 0 && (!best || da + db < best.total)) best = { da, db, total: da + db };
      }
    });

    if(best){
      const { da, db } = best;
      if(da === 1 && db === 1){
        const shared = parentsA.filter(p => parentsB.includes(p));
        const bothHaveTwo = parentsA.length >= 2 && parentsB.length >= 2;
        const isFull = bothHaveTwo && shared.length >= 2;
        return isFull ? 'Full Siblings' : 'Half-Siblings';
      }
      if(da === 1 || db === 1){
        const [elder, younger] = da < db ? [nodeA, nodeB] : [nodeB, nodeA];
        return `${elder.name} is ${younger.name}'s ${'Great-'.repeat(Math.max(da, db) - 2)}Aunt/Uncle`;
      }
      const minD = Math.min(da, db);
      const removed = Math.abs(da - db);
      let label = `${ordinal(minD - 1)} Cousins`;
      if(removed > 0) label += ` (${removed}x Removed)`;
      return label;
    }

    if(isPartner) return 'Partners / Mates';

    const explicit = model.relationships.find(r => r.nodes && r.nodes.includes(idA) && r.nodes.includes(idB));
    if(explicit) return explicit.type.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

    if(nodeA.siblingGroup && nodeA.siblingGroup === nodeB.siblingGroup) return 'Siblings (grouped)';

    return 'No known blood relation';
  }

  const COMPARE_MAX = 5;

  // How many litters a wolf has produced. Prefers the explicit "litter"
  // label on its children (set in the inspector) since that's the
  // ground truth when the user has used it; falls back to grouping
  // children by co-parent when no litter labels are present, as a rough
  // estimate (each distinct co-parent counted as one litter).
  function countLitters(id){
    const childrenIds = model.links.filter(l => l[0] === id).map(l => l[1]);
    if(!childrenIds.length) return 0;
    const labels = new Set(childrenIds.map(cid => (model.nodes[cid] || {}).litter).filter(Boolean));
    if(labels.size) return labels.size;
    const coParents = new Set();
    childrenIds.forEach(cid => {
      const parents = getParentsFor(cid).filter(p => p !== id).sort().join(',');
      coParents.add(parents);
    });
    return coParents.size;
  }

  function buildCompareCard(n, allIds){
    const parents = getParentsFor(n.id).map(id => model.nodes[id] && model.nodes[id].name).filter(Boolean);
    const children = model.links.filter(l => l[0] === n.id).map(l => model.nodes[l[1]] && model.nodes[l[1]].name).filter(Boolean);
    const partnerPair = model.partners.find(p => p.includes(n.id));
    const partnerName = partnerPair ? (model.nodes[partnerPair[0] === n.id ? partnerPair[1] : partnerPair[0]] || {}).name : null;
    const placeholderImg = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2280%22 height=%2280%22 viewBox=%220 0 80 80%22%3E%3Crect width=%2280%22 height=%2280%22 fill=%22%23ddd%22/%3E%3C/svg%3E';
    const age = getNodeAge(n);
    const branchRootId = getBranchRoot(n.id);
    const branchName = (model.nodes[branchRootId] && model.nodes[branchRootId].name) || n.name || 'Unknown';
    const branchColor = n.color || '#4aa3e0';
    const isOwnRoot = branchRootId === n.id;

    // Overview tab: core fields + how this wolf relates to every OTHER
    // wolf currently in the comparison (not just a single summarized line).
    const others = (allIds || []).filter(id => id !== n.id);
    const relationLines = others.map(oid => {
      const other = model.nodes[oid];
      if(!other) return '';
      return `<div class="cc-rel-line"><strong>${escapeHtml(other.name || 'Unnamed')}:</strong> ${escapeHtml(computeRelationship(n.id, oid))}</div>`;
    }).join('');
    const overviewTab = `
        <div class="cc-row"><strong>Gender:</strong> ${escapeHtml(n.gender || '—')}</div>
        <div class="cc-row"><strong>Rank/Title:</strong> ${escapeHtml(n.rank || '—')}</div>
        <div class="cc-row"><strong>Coat Color:</strong> ${escapeHtml(n.coat || '—')}</div>
        <div class="cc-row"><strong>Status:</strong> ${n.passed ? 'Passed Away' : (n.former ? 'Former Member' : 'Active')}</div>
        <div class="cc-row"><strong>Parents:</strong> ${parents.length ? escapeHtml(parents.join(', ')) : '—'}</div>
        <div class="cc-row"><strong>Partner:</strong> ${partnerName ? escapeHtml(partnerName) : '—'}</div>
        <div class="cc-row"><strong>Children:</strong> ${children.length ? escapeHtml(children.join(', ')) : '—'}</div>
        ${relationLines ? `<div class="cc-relations">${relationLines}</div>` : ''}
    `;

    // Details tab: the fields that didn't fit on Overview.
    const detailsTab = `
        <div class="cc-row"><strong>Pack/Faction:</strong> ${escapeHtml(n.pack || '—')}</div>
        <div class="cc-row"><strong>Birth Date:</strong> ${escapeHtml(n.birthDate || '—')}</div>
        <div class="cc-row"><strong>Death Date:</strong> ${escapeHtml(n.deathDate || '—')}</div>
        ${n.bio ? `<div class="cc-extra"><strong>Bio:</strong><br>${escapeHtml(n.bio)}</div>` : ''}
        ${n.skills ? `<div class="cc-extra"><strong>Skills:</strong><br>${escapeHtml(n.skills)}</div>` : ''}
        ${n.notes ? `<div class="cc-extra"><strong>Notes:</strong><br>${escapeHtml(n.notes)}</div>` : ''}
        ${!n.pack && !n.birthDate && !n.deathDate && !n.bio && !n.skills && !n.notes ? '<div class="cc-row">No extra details recorded.</div>' : ''}
    `;

    // Family tab: the wider family, not just direct parents/partner/children.
    const siblings = getSiblings(n.id).map(id => (model.nodes[id] || {}).name).filter(Boolean);
    const grandparents = getGrandparents(n.id).map(id => (model.nodes[id] || {}).name).filter(Boolean);
    const nieceNephewIds = new Set();
    getSiblings(n.id).forEach(sid => model.links.filter(l => l[0] === sid).forEach(l => nieceNephewIds.add(l[1])));
    const nieceNephews = Array.from(nieceNephewIds).map(id => (model.nodes[id] || {}).name).filter(Boolean);
    const familyTab = `
        <div class="cc-row"><strong>Grandparents:</strong> ${grandparents.length ? escapeHtml(grandparents.join(', ')) : '—'}</div>
        <div class="cc-row"><strong>Siblings:</strong> ${siblings.length ? escapeHtml(siblings.join(', ')) : '—'}</div>
        <div class="cc-row"><strong>Nieces/Nephews:</strong> ${nieceNephews.length ? escapeHtml(nieceNephews.join(', ')) : '—'}</div>
    `;

    // Stats tab: numbers you'd otherwise have to count by hand.
    const descendantMap = getDescendantMap(n.id);
    const lineageDepth = descendantMap.size ? Math.max(...Array.from(descendantMap.values())) : 0;
    const statsTab = `
        <div class="cc-stat-row"><span>Children</span><strong>${children.length}</strong></div>
        <div class="cc-stat-row"><span>Litters produced</span><strong>${countLitters(n.id)}</strong></div>
        <div class="cc-stat-row"><span>Total descendants</span><strong>${descendantMap.size}</strong></div>
        <div class="cc-stat-row"><span>Lineage depth</span><strong>${lineageDepth} gen</strong></div>
        <div class="cc-stat-row"><span>Generation</span><strong>Gen ${genText(n.id)}</strong></div>
    `;

    return `
      <div class="compare-card" style="border-top:4px solid ${escapeHtml(branchColor)};">
        <div class="cc-head">
          <img src="${escapeHtml(n.img || placeholderImg)}" onerror="this.src='${placeholderImg}'">
          <div>
            <div class="cc-name">${escapeHtml(n.name || 'Unnamed')}</div>
            <div class="cc-sub">Gen ${genText(n.id)} ${n.role ? '· ' + escapeHtml(n.role) : ''}${age !== null ? ' · Age ' + age : ''}</div>
            <div class="cc-branch" title="Traced through first recorded parent at each generation" style="color:${escapeHtml(branchColor)};">
              <span class="cc-branch-swatch" style="background:${escapeHtml(branchColor)};"></span>
              ${isOwnRoot ? 'Founder (no recorded parents)' : 'Branch: ' + escapeHtml(branchName)}
            </div>
          </div>
        </div>
        <div class="cc-tabs">
          <button class="cc-tab active" data-cc-tab="overview">Overview</button>
          <button class="cc-tab" data-cc-tab="details">Details</button>
          <button class="cc-tab" data-cc-tab="family">Family</button>
          <button class="cc-tab" data-cc-tab="stats">Stats</button>
        </div>
        <div class="cc-tab-panel active" data-cc-panel="overview">${overviewTab}</div>
        <div class="cc-tab-panel" data-cc-panel="details">${detailsTab}</div>
        <div class="cc-tab-panel" data-cc-panel="family">${familyTab}</div>
        <div class="cc-tab-panel" data-cc-panel="stats">${statsTab}</div>
        <button class="cc-open-inspector" data-open-inspector="${escapeHtml(n.id)}">Open in Inspector →</button>
      </div>
    `;
  }

  // Top banner: for exactly 2 wolves, the full relationship + generation/age
  // gap + COI line fits comfortably. For 3–5, that much text per pair would
  // overwhelm the banner, so it summarizes instead and the kinship matrix
  // below carries the pairwise detail.
  function buildCompareBanner(ids){
    if(ids.length === 2){
      const [a, b] = ids;
      const nA = model.nodes[a], nB = model.nodes[b];
      const relationship = computeRelationship(a, b);
      const genGap = Math.abs((nA.gen || 0) - (nB.gen || 0));
      const ageA = getNodeAge(nA), ageB = getNodeAge(nB);
      const ageGapText = (ageA !== null && ageB !== null) ? `${Math.abs(ageA - ageB)} year${Math.abs(ageA - ageB) === 1 ? '' : 's'} apart` : 'age unknown';
      return `<div>${escapeHtml(relationship)}</div>`
        + `<div class="compare-subline">${genGap} generation${genGap === 1 ? '' : 's'} apart · ${ageGapText}</div>`;
    }
    const gens = ids.map(id => model.nodes[id].gen || 0);
    const ages = ids.map(id => getNodeAge(model.nodes[id])).filter(a => a !== null);
    const genSpan = Math.max(...gens) - Math.min(...gens);
    const ageSpanText = ages.length ? `Ages ${Math.min(...ages)}–${Math.max(...ages)} (span of ${Math.max(...ages) - Math.min(...ages)})` : 'ages unknown';
    return `<div>Comparing ${ids.length} wolves — see the kinship matrix below for how each pair relates</div>`
      + `<div class="compare-subline">Spans ${genSpan} generation${genSpan === 1 ? '' : 's'} · ${ageSpanText}</div>`;
  }

  // Inbreeding/kinship section: a single prominent estimate for a pair, or
  // a full pairwise matrix for 3–5 wolves (diagonal blank, each cell is
  // that pair's estimated COI, color-coded by risk tier).
  function buildKinshipSection(ids){
    if(ids.length === 2){
      const [a, b] = ids;
      const coi = computeCOI(a, b);
      const tier = coiTier(coi);
      const pct = coi === null ? '—' : (coi * 100).toFixed(2) + '%';
      return `
        <div class="kinship-single" style="background:${tier.bg};color:${tier.color};">
          <strong>Estimated COI: ${pct}</strong> — ${tier.label} inbreeding risk
          <div class="kinship-note">Worked out from the parents in your tree. WolfPlay&#39;s own number is in the Bloodlines part of a wolf&#39;s page. ${tier.label === 'High' || tier.label === 'Very High' ? 'Breeding this pair is strongly discouraged.' : ''}</div>
        </div>`;
    }
    let rows = '<table class="kinship-matrix"><thead><tr><th></th>' +
      ids.map(id => `<th>${escapeHtml(model.nodes[id].name || 'Unnamed')}</th>`).join('') + '</tr></thead><tbody>';
    ids.forEach(rowId => {
      rows += `<tr><th>${escapeHtml(model.nodes[rowId].name || 'Unnamed')}</th>`;
      ids.forEach(colId => {
        if(rowId === colId){ rows += '<td class="kinship-diag">—</td>'; return; }
        const coi = computeCOI(rowId, colId);
        const tier = coiTier(coi);
        const pct = coi === null ? '—' : (coi * 100).toFixed(1) + '%';
        const rel = computeRelationship(rowId, colId);
        rows += `<td class="kinship-cell" data-a="${escapeHtml(rowId)}" data-b="${escapeHtml(colId)}" style="background:${tier.bg};color:${tier.color};" title="${escapeHtml(rel)} — click for details">${pct}</td>`;
      });
      rows += '</tr>';
    });
    rows += '</tbody></table><div class="kinship-note">How much family each pair shares. Click a number to see which ancestors.</div>';
    return rows;
  }

  // Expanded detail panel shown below the matrix when a cell is clicked:
  // the relationship, the COI, and every shared ancestor's contribution.
  function buildMatrixDetail(a, b){
    const nodeA = model.nodes[a], nodeB = model.nodes[b];
    if(!nodeA || !nodeB) return '';
    const rel = computeRelationship(a, b);
    const coi = computeCOI(a, b);
    const tier = coiTier(coi);
    const ancA = getAncestorMap(a), ancB = getAncestorMap(b);
    const shared = [];
    ancA.forEach((da, x) => { if(da > 0 && ancB.has(x) && ancB.get(x) > 0){ shared.push({ id: x, da, db: ancB.get(x) }); } });
    shared.forEach(s => { s.contribution = Math.pow(0.5, s.da + s.db + 1); });
    shared.sort((x, y) => y.contribution - x.contribution);
    const rows = shared.map(s => `<li><strong>${escapeHtml((model.nodes[s.id] || {}).name || 'Unknown')}</strong> — ${s.da} gen from ${escapeHtml(nodeA.name)}, ${s.db} gen from ${escapeHtml(nodeB.name)} (contributes ${(s.contribution * 100).toFixed(2)}%)</li>`).join('');
    return `
      <span class="cmd-close" data-close-matrix-detail="1" title="Close">&times;</span>
      <strong>${escapeHtml(nodeA.name || 'Unnamed')} &amp; ${escapeHtml(nodeB.name || 'Unnamed')}</strong> — ${escapeHtml(rel)}
      <div style="margin-top:4px;color:${tier.color};"><strong>Estimated COI: ${coi === null ? '—' : (coi * 100).toFixed(2) + '%'}</strong> — ${tier.label} inbreeding risk</div>
      ${rows ? `<div style="margin-top:6px;">Shared ancestor path${shared.length === 1 ? '' : 's'}:</div><ul>${rows}</ul>` : '<div style="margin-top:6px;">No shared ancestors found within the tracked range.</div>'}
    `;
  }

  // Shared-ancestors / shared-descendants section, common to ALL selected
  // wolves (not just a pair) — useful both for 2 wolves and for a larger
  // group, e.g. spotting that a whole litter traces back to one grandparent.
  function buildSharedSection(ids){
    const ancestors = computeSharedAncestors(ids);
    const descendants = computeSharedDescendants(ids);
    if(!ancestors.length && !descendants.length) return '';
    function listBlock(title, items){
      if(!items.length) return '';
      const rows = items
        .sort((a, b) => Math.min(...a.distances) - Math.min(...b.distances))
        .map(it => `<li><strong>${escapeHtml(it.name)}</strong> — ${it.distances.map(d => d + ' gen').join(', ')}</li>`)
        .join('');
      return `<div class="shared-block"><div class="shared-title">${title}</div><ul>${rows}</ul></div>`;
    }
    return `<div class="compare-shared-inner">`
      + listBlock(`Shared ancestors (all ${ids.length})`, ancestors)
      + listBlock(`Shared descendants (all ${ids.length})`, descendants)
      + `</div>`;
  }

  function openComparePanel(ids){
    ids = (Array.isArray(ids) ? ids : []).filter(id => model.nodes[id]);
    ids = Array.from(new Set(ids)).slice(0, COMPARE_MAX);
    if(ids.length < 2) return;
    const panel = document.getElementById('compare-panel');
    if(!panel) return;
    const banner = document.getElementById('compare-relationship-banner');
    const diagramEl = document.getElementById('compare-diagram');
    const calloutEl = document.getElementById('compare-callout');
    const kinshipEl = document.getElementById('compare-kinship');
    const matrixDetailEl = document.getElementById('compare-matrix-detail');
    const sharedEl = document.getElementById('compare-shared');
    const grid = document.getElementById('compare-grid');

    if(banner) banner.innerHTML = buildCompareBanner(ids);
    const tableEl = document.getElementById('compare-table');
    if(tableEl) tableEl.innerHTML = buildCompareTable(ids);
    panel.querySelectorAll('details').forEach(d => d.open = false);
    if(diagramEl) diagramEl.innerHTML = buildCompareDiagram(ids);
    if(calloutEl) calloutEl.innerHTML = buildMostRelatedCallout(ids);
    if(kinshipEl) kinshipEl.innerHTML = buildKinshipSection(ids);
    if(matrixDetailEl){ matrixDetailEl.classList.add('hidden'); matrixDetailEl.innerHTML = ''; }
    if(sharedEl) sharedEl.innerHTML = buildSharedSection(ids);

    // Matrix cells: click to expand the full ancestor-path breakdown for
    // that pair in the detail panel underneath the matrix.
    if(kinshipEl && matrixDetailEl){
      kinshipEl.querySelectorAll('.kinship-cell').forEach(cell => {
        cell.addEventListener('click', () => {
          const a = cell.getAttribute('data-a'), b = cell.getAttribute('data-b');
          matrixDetailEl.innerHTML = buildMatrixDetail(a, b);
          matrixDetailEl.classList.remove('hidden');
          const closeBtn = matrixDetailEl.querySelector('[data-close-matrix-detail]');
          if(closeBtn) closeBtn.addEventListener('click', () => {
            matrixDetailEl.classList.add('hidden');
            matrixDetailEl.innerHTML = '';
          });
          matrixDetailEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        });
      });
    }

    if(grid){
      grid.innerHTML = ids.map(id => buildCompareCard(model.nodes[id], ids)).join('');
      grid.querySelectorAll('[data-open-inspector]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-open-inspector');
          closeComparePanel();
          selectNode(id);
          centerOnNode(id);
        });
      });
      // Per-card tabs (Overview / Details / Family / Stats) — each card
      // manages its own active tab independently of the others.
      grid.querySelectorAll('.compare-card').forEach(card => {
        card.querySelectorAll('.cc-tab').forEach(tabBtn => {
          tabBtn.addEventListener('click', () => {
            const tab = tabBtn.getAttribute('data-cc-tab');
            card.querySelectorAll('.cc-tab').forEach(b => b.classList.toggle('active', b === tabBtn));
            card.querySelectorAll('.cc-tab-panel').forEach(p => p.classList.toggle('active', p.getAttribute('data-cc-panel') === tab));
          });
        });
      });
    }
    panel.classList.remove('hidden');
  }

  function buildCompareTable(ids){
    const wolves = ids.map(id => model.nodes[id]);
    const names = list => list.map(i => (model.nodes[i] || {}).name).filter(Boolean).join(', ');
    const rows = [
      ['Gender', n => n.gender === 'male' ? '♂ Male' : n.gender === 'female' ? '♀ Female' : ''],
      ['Age', n => { const age = getNodeAge(n); return age === null ? '' : (n.passed ? 'Died at ' + age : String(age)); }],
      ['Born', n => bornText(n)],
      ['Generation', n => mmGeneration(n) || ''],
      ['Rarity', n => n.rarity >= 0 ? n.rarity : '', true],
      ['Talents', n => n.talents >= 0 ? n.talents : '', true],
      ['Weather vitals', n => totalVitals(n) || '', true],
      ['Coat', n => n.coat || ''],
      ['Mates', n => names(model.partners.filter(p => p.includes(n.id)).map(p => p[0] === n.id ? p[1] : p[0]))],
      ['Pups', n => model.links.filter(l => l[0] === n.id).length]
    ];
    const head = wolves.map(n => '<th>' + wolfThumb(n).outerHTML + '<div>' + escapeHtml(n.name || 'Unnamed') + '</div></th>').join('');
    const body = rows.map(([label, read, highWins]) => {
      const values = wolves.map(read);
      if(values.every(v => v === '')) return '';
      const numbers = values.filter(v => v !== '').map(Number);
      const best = highWins && new Set(numbers).size > 1 ? Math.max(...numbers) : null;
      return '<tr><td>' + label + '</td>' + values.map(v =>
        '<td' + (best !== null && Number(v) === best && v !== '' ? ' class="best"' : '') + '>' + (v === '' ? '—' : escapeHtml(v)) + '</td>').join('') + '</tr>';
    }).join('');

    let verdict = '';
    if(wolves.length === 2){
      const [a, b] = wolves;
      const coi = computeCOI(a.id, b.id) || 0;
      const percent = (coi * 100).toFixed(1) + '% shared';
      let kind = 'good', text = coi > 0 ? 'Fine to pair: only distant family (' + percent + ')' : 'Good pair: not related';
      if(a.passed || b.passed){ kind = 'no'; text = 'Cannot breed: ' + ((a.passed ? a : b).name || 'one wolf') + ' has passed'; }
      else if(!a.gender || !b.gender){ kind = 'warn'; text = 'Add both genders to check if they can breed'; }
      else if(a.gender === b.gender){ kind = 'no'; text = 'Cannot breed together: both are ' + a.gender; }
      else if(coi > 0.03125){ kind = 'warn'; text = 'Too closely related to pair (' + percent + ')'; }
      verdict = '<div class="compare-verdict ' + kind + '">' + escapeHtml(text) + '</div>';
    }
    return verdict + '<div class="compare-scroll"><table><tr><th></th>' + head + '</tr>' + body + '</table></div>';
  }

  function closeComparePanel(){
    const panel = document.getElementById('compare-panel');
    if(panel) panel.classList.add('hidden');
  }

  const compareCloseBtn = document.getElementById('btn-close-compare');
  if(compareCloseBtn) compareCloseBtn.addEventListener('click', closeComparePanel);
  const compareOverlay = document.getElementById('compare-panel-overlay');
  if(compareOverlay) compareOverlay.addEventListener('click', closeComparePanel);

  // Compare Mode button: compare what is picked, otherwise start picking
  const btnCompareMode = document.getElementById('btn-compare-mode');
  if(btnCompareMode){
    btnCompareMode.addEventListener('click', e => {
      e.stopPropagation();
      const treeLink = document.querySelector('.nav-link');
      if(treeLink && !treeLink.classList.contains('active')) treeLink.click();
      if(multiSelection.size >= 2 && multiSelection.size <= COMPARE_MAX) openComparePanel([...multiSelection]);
      else setMultiMode(true);
    });
  }
  document.querySelectorAll('.nav-link').forEach(link => link.addEventListener('click', () => {
    if(link.dataset.page !== document.querySelector('.nav-link').dataset.page) setMultiMode(false);
  }));

  function linkPartnersManual(a, b) {
  if(!a || !b || a === b) return;

  // Prevent duplicates
  if(model.partners.some(p =>
    (p[0] === a && p[1] === b) ||
    (p[0] === b && p[1] === a)
  )) return;

  model.partners.push([a, b]);
  const nA = model.nodes[a], nB = model.nodes[b];
  if(nA) renderNode(nA);
  if(nB) renderNode(nB);
  drawLines();
  saveModel();
}
  // Example usage of manual partner linking
  // linkPartnersManual('node1', 'node2');

  // Link partners button - link two selected nodes as partners
  const btnLinkPartners = document.getElementById('btn-link-partners');
  if(btnLinkPartners) btnLinkPartners.addEventListener('click', () => {
    const selected = Array.from(multiSelection);
    if(selected.length !== 2) {
      customAlert('Select exactly 2 wolves to link as partners. Hold Ctrl/Cmd or press M to toggle Multi-Select Mode.');
      return;
    }

    const [id1, id2] = selected;
    const n1 = model.nodes[id1];
    const n2 = model.nodes[id2];

    if(!n1 || !n2) {
      customAlert('Invalid selection.');
      return;
    }

    // Check if already partners
    const alreadyPartners = model.partners.some(p => 
      (p[0] === id1 && p[1] === id2) || (p[0] === id2 && p[1] === id1)
    );

    if(alreadyPartners) {
      customAlert('These wolves are already mates.');
      return;
    }

    // Add partnership
    model.partners.push([id1, id2]);
    
    // Align partners
    alignPartners(id1, id2);

    // Re-render
    renderNode(n1);
    renderNode(n2);
    clearLines();
    drawLines();
    saveModel();
    
    customAlert('Linked as mates!');
    clearMultiSelection();
  });

  // Link relatives button - link selected nodes as parent-child
  const btnLinkRelatives = document.getElementById('btn-link-relatives');
  if(btnLinkRelatives) btnLinkRelatives.addEventListener('click', () => {
    const selected = Array.from(multiSelection);
    if(selected.length !== 2) {
      customAlert('Select exactly 2 wolves. First: parent, Second: child. Hold Ctrl/Cmd or press M.');
      return;
    }

    const [parentId, childId] = selected;
    const parent = model.nodes[parentId];
    const child = model.nodes[childId];

    if(!parent || !child) {
      customAlert('Invalid selection.');
      return;
    }

    // Check if already linked
    const alreadyLinked = model.links.some(l => l[0] === parentId && l[1] === childId);
    if(alreadyLinked) {
      customAlert('This parent-child link already exists.');
      return;
    }

    // Validate role
    if(!validateRoleForNode(childId, 'Son')) {
      customAlert('Cannot create this parent-child link due to role conflicts.');
      return;
    }

    // Add link
    model.links.push([parentId, childId]);
    
    // Update child role
    child.role = 'Son';
    
    // Recalculate generations
    recalculateGenerations();

    // Re-render
    renderNode(parent);
    renderNode(child);
    Object.values(model.nodes).forEach(renderNode);
    clearLines();
    drawLines();
    saveModel();
    
    customAlert('Linked as parent and pup!');
    clearMultiSelection();
  });

  // autosave indicator refresh
  setInterval(()=>{ if(saveStatus) saveStatus.textContent = slotSaveFailed ? 'Save failed' : 'Autosaved'; }, 3000);

if(btnUnlinkPartner) btnUnlinkPartner.addEventListener('click', () => {
  if (!selectedId) {
    customAlert('Select a wolf first.');
    return;
  }

  const before = model.partners.length;

  // Collect the IDs of partners about to be removed so we can re-render them
  // (their 💞 icon needs to disappear once the link is gone).
  const affectedIds = new Set([selectedId]);
  model.partners.forEach(([a, b]) => {
    if (a === selectedId) affectedIds.add(b);
    if (b === selectedId) affectedIds.add(a);
  });

  // Remove any partner pair containing this wolf
  model.partners = model.partners.filter(
    ([a, b]) => a !== selectedId && b !== selectedId
  );

  if (model.partners.length === before) {
    customAlert('This wolf has no partner to unlink.');
    return;
  }

  // Re-render affected nodes so role icons update immediately
  affectedIds.forEach(id => { const node = model.nodes[id]; if(node) renderNode(node); });

  drawLines();
  saveModel();

  customAlert('Partner unlinked successfully.');
});

document.getElementById('btn-unlink-parents')?.addEventListener('click', () => {
  const wolf = model.nodes[selectedId];
  if(!wolf){ customAlert('Select a wolf first.'); return; }
  const parents = model.links.filter(l => l[1] === wolf.id).map(l => (model.nodes[l[0]] || {}).name);
  if(!parents.length){ customAlert('This wolf has no parents linked.'); return; }
  customConfirm(`Unlink ${wolf.name} from ${parents.join(' and ')}? The wolves stay in your tree.`, () => {
    model.links = model.links.filter(l => l[1] !== wolf.id);
    recalculateGenerations();
    Object.values(model.nodes).forEach(renderNode);
    drawLines();
    saveModel();
    selectNode(wolf.id);
  });
});

function clearLines() {
  const svg = document.getElementById('lines');
  if (svg) svg.innerHTML = '';
}

  // --- Paste a WolfPlay wolf page ---------------------------------------
  // The user copies a wolf page (Ctrl+A, Ctrl+C) and pastes it here. This only
  // reads the pasted text; it never contacts WolfPlay. Everything before
  // "Wolf Number:" (menus, chatbox) is ignored apart from the wolf's name.
  (function setupWolfPagePaste(){
    const modal = document.getElementById('wolfpage-modal');
    const box = document.getElementById('wolfpage-box');
    const result = document.getElementById('wolfpage-result');
    const missingList = document.getElementById('wolfpage-missing');
    if(!modal || !box) return;

    // "💌0002 Mixxy" and "Mixxy" are the same wolf
    const bareName = (name) => String(name || '').toLowerCase()
      .replace(/\s*\([^)]*\)\s*$/, '').replace(/^[^\p{L}\p{N}]+/u, '').replace(/^\d+\s+/, '').replace(/[^\p{L}\p{N})]+$/u, '').trim();
    // The number in a name ("0092 Berry" -> 92). Two wolves can share a name
    // but not a number, so different numbers mean different wolves.
    const nameNumber = (name) => { const m = String(name || '').match(/^[^\p{L}\p{N}]*(\d+)(?=\s)/u); return m ? parseInt(m[1], 10) : null; };
    const sameName = (a, b) => {
      const x = nameNumber(a), y = nameNumber(b);
      return bareName(a) === bareName(b) && (x === null || y === null || x === y);
    };
    const isBlank = (v) => !v || /^(n\/?a|none|unknown|-+)$/i.test(v);
    // Biographies write "Sand Storm (Second Litter) and Fox Tail"
    const nameList = (text) => String(text || '').replace(/\([^)]*\)/g, '').split(/[,;|&\n]+|\s+and\s+/i).map(s => s.trim()).filter(s => !isBlank(s) && looksLikeName(s));

    // The text on the same line as "Label:". Biographies are free writing, so
    // later lines are never taken to be names.
    const labelled = (text, label) => (String(text).match(new RegExp('^[ \\t]*' + label + '[ \\t]*:[ \\t]*(.*)$', 'm')) || [])[1] || '';
    // Leaves out sentences, dates and times
    const looksLikeName = (s) => s.length <= 40 && !/[:.!?\/]/.test(s) && s.split(/\s+/).length <= 5;

    function parseWolfPage(text){
      const clean = String(text).replace(/\r/g, '').replace(/ /g, ' ');
      const start = clean.search(/Wolf Number\s*:/);
      if(start < 0) return null;
      const body = clean.slice(start);
      const number = (body.match(/Wolf Number\s*:\s*(\d+)/) || [])[1];
      const name = clean.slice(0, start).split('\n').map(s => s.trim())
        .filter(s => s && !/Paws Up$/i.test(s)).pop();
      if(!number || !name || name.length > 60) return null;

      const line = (label) => {
        const m = body.match(new RegExp('^[ \\t]*' + label + '[ \\t]*:[ \\t]*(.*)$', 'm'));
        return m ? m[1].trim() : '';
      };
      const value = (label) => { const v = line(label); return isBlank(v) ? '' : v; };
      const number_ = (label) => { const m = line(label).match(/-?\d+/); return m ? parseInt(m[0], 10) : undefined; };
      const between = (from, to) => { const m = body.match(new RegExp(from + '([\\s\\S]*?)(?=' + to + '|$(?![\\s\\S]))', 'm')); return m ? m[1] : ''; };
      const weather = (label) => { const m = body.match(new RegExp(label + '\\s*:\\s*([+-]?\\d+)')); return m ? parseInt(m[1], 10) : undefined; };

      const deathDate = normalizeDateString(value('Deathdate'));
      const passed = !!deathDate || /deceased/i.test(line('Age'));
      const pack = value('Pack');
      const offspring = between('^[ \\t]*Offspring[ \\t]*$', '^[ \\t]*Breeding Info');
      const living = labelled(offspring, 'Living');
      const dead = labelled(offspring, 'Deceased');

      // The list that appears after clicking the "Offspring" button
      const listStart = body.search(/(?:Living|Deceased) offspring of this wolf/i);
      const list = listStart < 0 ? '' : body.slice(listStart).split(/^[ \t]*Killsheet/m)[0];
      const pups = [...list.matchAll(/^[ \t]*(.+)\n\s*Age:[ \t]*(\d+|Deceased)\s*\n[ \t]*(Male|Female)\s*\n[ \t]*Rarity:[ \t]*(\d+)\s*\n[ \t]*Talents:[ \t]*(\d+)/gm)]
        .map(m => ({ name: m[1].trim(), age: /^\d+$/.test(m[2]) ? parseInt(m[2], 10) : undefined, gender: m[3].toLowerCase(), rarity: parseInt(m[4], 10), talents: parseInt(m[5], 10) }));

      return {
        pups,
        number,
        name,
        gender: /female/i.test(line('Gender')) ? 'female' : /male/i.test(line('Gender')) ? 'male' : 'other',
        passed,
        birthDate: normalizeDateString(value('Birthdate')),
        deathDate,
        deathAge: number_('Death Age'),
        gameAge: passed ? undefined : number_('Age'),
        // Dead wolves are all moved to The Heavens, so keep the pack they came from
        pack: /^the heavens$/i.test(pack) ? value('Last Owner') : pack,
        rank: value('Rank'),
        coat: value('Base Coat').replace(/\s*\([^)]*\)\s*$/, ''),
        skills: value('Talent'),
        rarity: number_('Rarity Score'),
        talents: number_('Talent Count'),
        vitalFlood: weather('Flood'),
        vitalEarthquake: weather('Earthquake'),
        vitalHurricane: weather('Hurricane'),
        vitalBlizzard: weather('Blizzard'),
        bio: between('^[ \\t]*Biography[ \\t]*$', '^[ \\t]*(?:Mate|Former Mate|Sibling\\(s\\)|Offspring|Breeding Info)\\b').trim(),
        notes: [['Generation', value('Generation')], ['Offspring count', line('Offspring Count')], ['Breeder', value('Breeder')]]
          .filter(p => p[1]).map(p => p[0] + ': ' + p[1]).join('\n'),
        offspringCount: number_('Offspring Count'),
        sire: value('Sire'),
        dam: value('Dam'),
        mates: nameList(labelled(body, 'Mate')),
        children: [...nameList(living), ...nameList(dead)]
      };
    }

    function findWolf(page){
      const nodes = Object.values(model.nodes);
      const numberOf = n => (String(n.profileLink || '').match(/(?:^|[?&]id=)(\d+)(?:$|&)/) || [])[1];
      const known = model.nodes['p' + page.number] || nodes.find(n => numberOf(n) === page.number);
      if(known) return known;
      // Otherwise a wolf with the same name that has no WolfPlay number yet
      const byName = nodes.filter(n => !numberOf(n) && sameName(n.name, page.name));
      return byName.length === 1 ? byName[0] : null;
    }

    // Place new cards on their generation row, then draw and save once
    function finishAdding(added){
      recalculateGenerations();
      added.forEach((id, i) => {
        const n = model.nodes[id], later = new Set(added.slice(i + 1));
        const row = Object.values(model.nodes).filter(o => o.gen === n.gen && o.id !== id && !later.has(o.id));
        n.x = row.length ? Math.max(...row.map(o => o.x || 0)) + 150 : 520;
        n.y = genY[n.gen] || genY[genY.length - 1];
      });
      Object.values(model.nodes).forEach(renderNode);
      drawLines();
      saveModel();
    }

    // Pass a list as 'batch' when adding many wolves, then call finishAdding(batch)
    function addWolfPage(page, batch){
      const added = batch || [], problems = [];
      const newNode = (opts) => {
        const id = createNode(Object.assign({ skipSave: true, role: 'Member' }, opts));
        added.push(id);
        return model.nodes[id];
      };

      let wolf = findWolf(page);
      const isNew = !wolf;
      if(isNew) wolf = newNode({ id: 'p' + page.number, name: page.name });
      const wasPlaceholder = !!wolf.placeholder;

      // Fill in what's empty; anything already typed in by hand is kept
      if(isNew || wasPlaceholder) wolf.name = page.name;
      ['birthDate','deathDate','deathAge','pack','rank','coat','skills','rarity','talents',
       'vitalFlood','vitalEarthquake','vitalHurricane','vitalBlizzard','bio','notes'].forEach(key => {
        const empty = wolf[key] === undefined || wolf[key] === null || wolf[key] === '';
        if(empty && page[key] !== undefined && page[key] !== '') wolf[key] = page[key];
      });
      if(!wolf.gender || wolf.gender === 'other') wolf.gender = page.gender;
      if(page.passed) wolf.passed = true;
      if(page.gameAge !== undefined){ wolf.gameAge = page.gameAge; wolf.gameAgeStep = dateToSeasonStep(new Date()); }
      if(wolf.birthDate) wolf.birthSeasonStep = dateToSeasonStep(new Date(wolf.birthDate + 'T00:00:00'));
      wolf.profileLink = page.number;
      delete wolf.placeholder;

      // A relative named on the page: use the wolf already in the tree, or
      // hold a place for it until its own page is pasted
      // Pups are often named after ancestors, so a copied link's wolf number
      // beats the name, and so do dates
      const numberOf = n => (String(n.profileLink || '').match(/(?:^|[?&]id=)(\d+)(?:$|&)/) || [])[1];
      const relative = (name, gender, fits) => {
        const number = (page.ids || {})[name];
        if(number){
          const known = model.nodes['p' + number] || Object.values(model.nodes).find(n => numberOf(n) === number);
          if(known) return known;
        }
        let matches = Object.values(model.nodes).filter(n => n.id !== wolf.id && sameName(n.name, name)
          && (number ? !numberOf(n) : (!fits || fits(n))));
        const prefer = test => { const some = matches.filter(test); if(some.length) matches = some; };
        if(nameNumber(name) !== null) prefer(n => nameNumber(n.name) === nameNumber(name));
        prefer(n => !n.placeholder);
        if(matches.length > 1){ problems.push(`More than one wolf is called "${name}", so link that one by hand.`); return null; }
        if(matches.length === 1) return matches[0];
        const node = newNode({ name, gender });
        node.placeholder = true;
        if(number) node.profileLink = number;
        return node;
      };
      // Could 'older' have been alive when 'younger' was born?
      const couldParent = (older, younger) => {
        if(!younger.birthDate) return true;
        if(older.birthDate && younger.birthDate < older.birthDate) return false;
        return !older.deathDate || Date.parse(younger.birthDate) - Date.parse(older.deathDate) <= 3 * 86400000;
      };
      const aliveTogether = other => !(wolf.deathDate && other.birthDate > wolf.deathDate)
        && !(other.deathDate && wolf.birthDate > other.deathDate);
      const addParent = (parent, child) => {
        if(!parent || !child || parent === child) return;
        if(model.links.some(l => l[0] === parent.id && l[1] === child.id)) return;
        if(getParentsFor(child.id, false).length >= 2 || getAllAncestors(parent.id).includes(child.id)){
          problems.push(`Could not set ${parent.name} as a parent of ${child.name}; check their links.`);
          return;
        }
        model.links.push([parent.id, child.id]);
      };
      const addPartner = (a, b) => {
        if(a && b && a !== b && !model.partners.some(p => p.includes(a.id) && p.includes(b.id))) model.partners.push([a.id, b.id]);
      };

      const sire = page.sire ? relative(page.sire, 'male', n => couldParent(n, wolf)) : null;
      const dam = page.dam ? relative(page.dam, 'female', n => couldParent(n, wolf)) : null;
      // A page that names both parents settles it: drop any other parent links
      if(sire && dam && sire !== dam){
        const wrong = model.links.filter(l => l[1] === wolf.id && l[0] !== sire.id && l[0] !== dam.id);
        if(wrong.length){
          model.links = model.links.filter(l => !wrong.includes(l));
          problems.push(`Replaced the old parents (${wrong.map(l => (model.nodes[l[0]] || {}).name).join(' and ')}) with the ones on this page.`);
        }
      }
      addParent(sire, wolf);
      addParent(dam, wolf);
      addPartner(sire, dam);
      page.mates.forEach(name => addPartner(wolf, relative(name, undefined, aliveTogether)));
      page.pups.forEach(pup => {
        const node = relative(pup.name, pup.gender);
        if(!node) return;
        if(node.placeholder && nameNumber(node.name) === null) node.name = pup.name;
        if(!node.gender || node.gender === 'other') node.gender = pup.gender;
        if(node.rarity === undefined) node.rarity = pup.rarity;
        if(node.talents === undefined) node.talents = pup.talents;
        if(pup.age !== undefined && !node.passed){ node.gameAge = pup.age; node.gameAgeStep = dateToSeasonStep(new Date()); }
        addParent(wolf, node);
      });
      page.children.forEach(name => addParent(wolf, relative(name, undefined, child => couldParent(wolf, child))));

      const childCount = model.links.filter(l => l[0] === wolf.id).length;
      if(page.offspringCount !== undefined && page.offspringCount > childCount){
        problems.push(`The page says ${page.offspringCount} offspring but only ${childCount} are linked. `
          + (page.pups.length ? 'The rest (such as pups that have died) connect when you paste their own pages.'
                              : 'If the page has an Offspring button, click it so the list shows, then copy again.'));
      }

      if(!batch) finishAdding(added);

      return { wolf, isNew: isNew || wasPlaceholder, problems, pupCount: page.pups.length };
    }

    // --- WolfPlay's "Export Wolf Data" file (a spreadsheet of your wolves) ---
    function readCsv(text){
      const rows = [];
      let row = [], field = '', quoted = false;
      let src = String(text).replace(/\r/g, '');
      if(src.charCodeAt(0) === 65279) src = src.slice(1); // byte order mark
      for(let i = 0; i < src.length; i++){
        const c = src[i];
        if(quoted){
          if(c !== '"') field += c;
          else if(src[i + 1] === '"'){ field += '"'; i++; }
          else quoted = false;
        } else if(c === '"') quoted = true;
        else if(c === ','){ row.push(field); field = ''; }
        else if(c === '\n'){ row.push(field); rows.push(row); row = []; field = ''; }
        else field += c;
      }
      if(field || row.length){ row.push(field); rows.push(row); }
      return rows.filter(r => r.some(v => v.trim()));
    }
    // The file writes emoji as codes such as &#127868;
    const decodeCodes = (s) => String(s || '')
      .replace(/&#(x?)([0-9a-f]+);/gi, (all, hex, code) => { try { return String.fromCodePoint(parseInt(code, hex ? 16 : 10)); } catch(e) { return all; } })
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();

    function parseWolfExport(text){
      const [header, ...rows] = readCsv(text);
      if(!header) return null;
      const columns = header.map(h => h.trim().toLowerCase());
      if(!['name', 'id', 'sire', 'dam'].every(c => columns.includes(c))) return null;
      return rows.map(row => {
        const get = (column) => { const v = decodeCodes(row[columns.indexOf(column)]); return isBlank(v) ? '' : v; };
        const num = (column) => /^-?\d+$/.test(get(column)) ? parseInt(get(column), 10) : undefined;
        return {
          number: get('id'),
          name: get('name'),
          gender: /^f/i.test(get('sex')) ? 'female' : /^m/i.test(get('sex')) ? 'male' : 'other',
          passed: false,
          gameAge: num('age'),
          coat: get('base color'),
          rarity: num('rarity'),
          talents: num('talents'),
          notes: [['Generation', get('gen')], ['Defect', get('defect')], ['Boost', get('boost')], ['Weather total', get('weather')], ['Private notes', get('private notes')]]
            .filter(p => p[1]).map(p => p[0] + ': ' + p[1]).join('\n'),
          sire: get('sire'),
          dam: get('dam'),
          mates: [], pups: [], children: []
        };
      }).filter(w => /^\d+$/.test(w.number) && w.name);
    }

    const exportButton = document.getElementById('import-wolfdata');
    const exportInput = document.getElementById('wolfdata-file');
    if(exportButton && exportInput){
      exportButton.addEventListener('click', () => {
        if(readOnlyMode){ customAlert('Switch to Edit Mode first, then import.'); return; }
        exportInput.value = '';
        exportInput.click();
      });
      exportInput.addEventListener('change', async () => {
        const file = exportInput.files[0];
        if(!file) return;
        const wolves = parseWolfExport(await file.text());
        if(!wolves || !wolves.length){ customAlert('That is not a WolfPlay "Export Wolf Data" file.'); return; }
        let added = 0;
        const problems = [];
        const batch = [];
        wolves.forEach(wolf => {
          const done = addWolfPage(wolf, batch);
          if(done.isNew) added++;
          problems.push(...done.problems);
        });
        finishAdding(batch);
        const summary = `Imported ${wolves.length} wolves from the file (${added} new, ${wolves.length - added} already in your tree).`;
        customConfirm([summary, ...problems, 'Arrange the tree now?'].join(' '), () => autoArrangeTree());
      });
    }
    function showMissing(){
      const names = Object.values(model.nodes).filter(n => n.placeholder).map(n => n.name);
      missingList.textContent = names.length ? 'Pages still to paste: ' + names.join(', ') : '';
    }

    // The copied page also carries its links, which give each relative's number
    function linkNumbers(html){
      const ids = {};
      if(!html) return ids;
      new DOMParser().parseFromString(html, 'text/html').querySelectorAll('a[href*="wolf.php?id="]').forEach(a => {
        const name = a.textContent.replace(/\s+/g, ' ').trim();
        const match = a.getAttribute('href').match(/wolf\.php\?id=(\d+)(?!.*follow)/);
        if(name && match) ids[name] = ids[name] && ids[name] !== match[1] ? '' : match[1];
      });
      return ids;
    }

    function handle(text, html){
      if(readOnlyMode){ result.textContent = 'Switch to Edit Mode first, then paste again.'; return; }
      const page = parseWolfPage(text);
      if(!page){ result.textContent = 'That does not look like a whole wolf page. On the wolf\'s page press Ctrl+A, then Ctrl+C, and paste here.'; return; }
      page.ids = linkNumbers(html);
      const { wolf, isNew, problems, pupCount } = addWolfPage(page);
      const fromList = pupCount ? ` and ${pupCount} offspring from its list` : '';
      result.textContent = [`✓ ${isNew ? 'Added' : 'Updated'} ${wolf.name}${fromList}`, ...problems].join('\n');
      showMissing();
    }

    function open(){
      result.textContent = '';
      box.value = '';
      showMissing();
      modal.classList.remove('hidden');
      box.focus();
    }
    const close = () => modal.classList.add('hidden');

    const openButton = document.getElementById('paste-wolfpage');
    if(openButton) openButton.addEventListener('click', open);
    document.getElementById('wolfpage-close').addEventListener('click', close);
    document.getElementById('wolfpage-overlay').addEventListener('click', close);
    document.getElementById('wolfpage-arrange').addEventListener('click', () => { close(); autoArrangeTree(); fitToScreen(); });
    modal.addEventListener('keydown', e => { if(e.key === 'Escape') close(); });
    box.addEventListener('paste', e => {
      e.preventDefault();
      handle(e.clipboardData.getData('text/plain'), e.clipboardData.getData('text/html'));
    });
  })();

  // --- Toolbar menus (File ▾ / Export ▾ / View Settings ▾ / ⚙ settings) ---
  // Generic open/close: click a trigger to toggle its panel, click anywhere
  // else (or another trigger) to close whatever's open. Doesn't touch any
  // of the buttons/inputs living inside the panels — those keep whatever
  // listeners were already wired to their ids elsewhere in this file.
  (function setupToolbarMenus(){
    const triggers = Array.from(document.querySelectorAll('.menu-trigger'));
    function closeAll(except){
      triggers.forEach(t => {
        if(t === except) return;
        const panel = document.getElementById(t.getAttribute('data-menu'));
        if(panel) panel.classList.add('hidden');
        t.classList.remove('open');
      });
    }
    triggers.forEach(t => {
      t.addEventListener('click', (e) => {
        e.stopPropagation();
        const panel = document.getElementById(t.getAttribute('data-menu'));
        if(!panel) return;
        const willOpen = panel.classList.contains('hidden');
        closeAll(t);
        panel.classList.toggle('hidden', !willOpen);
        t.classList.toggle('open', willOpen);
      });
    });
    document.addEventListener('click', () => closeAll(null));
    document.querySelectorAll('.menu-panel').forEach(p => p.addEventListener('click', e => e.stopPropagation()));
  })();

  // Edit Mode toggle: keep its own on/off look in sync purely for styling
  // (the existing click handler elsewhere already owns the actual
  // read-only logic and the button's text).
  (function setupEditModeSwitchStyle(){
    const btn = document.getElementById('btn-toggle-readonly');
    if(!btn) return;
    const sync = () => btn.classList.toggle('is-on', btn.textContent.trim() === 'Edit Mode');
    btn.addEventListener('click', () => setTimeout(sync, 0));
    sync();
  })();

  // Initial disabled-state pass, so Undo/Redo/Sibling Group buttons start
  // out correctly greyed on first load instead of only updating after the
  // first action.
  updateUndoRedoButtons();
  updateMultiSelectHint();

}); // DOMContentLoaded end