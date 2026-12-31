/* Jobolino : « En direct ». On regarde les agents travailler, comme dans un film :
   - l'agent Lettre écrit la lettre de motivation sous tes yeux,
   - l'agent CV adapte le CV, section par section,
   - l'agent Candidature ouvre l'offre, télécharge les PDF, les importe dans le formulaire et postule.
   Les agents (tâche Claude « Agents Jobello ») écrivent leur avancement dans docs path direct/<id de la candidature> :
     { entreprise, poste, lettre: { texte, fini }, cv: { texte, fini }, journal: [{ le, qui: chef|lettre|cv|postuleur, n, t }], fin }
   Les documents définitifs restent documents/<lettre> et documents/<cvAdapte> (l'écran les montre dès qu'ils existent).
   S'ouvre avec le bouton « Regarder en direct » (accueil, fin du swipe), ou avec ?direct dans l'adresse
   (la tâche ouvre https://…/Jobello/?agent=1&direct=1 dans Chrome sur l'ordinateur). */
(function () {
  const css = `
  .dv-ov{position:fixed;inset:0;z-index:40;background:var(--bg);display:flex;flex-direction:column;overflow:auto;padding:calc(10px + env(safe-area-inset-top,0px)) 14px calc(12px + env(safe-area-inset-bottom,0px));overscroll-behavior:contain}
  .dv-top{display:flex;align-items:center;gap:10px;margin-bottom:8px}
  .dv-top h2{margin:0;font-family:var(--display);font-size:1.125rem;display:flex;align-items:center;gap:8px}
  .dv-live{display:inline-flex;align-items:center;gap:6px;font-size:.75rem;font-weight:800;letter-spacing:.06em;color:#fff;background:#c23b2e;padding:2px 8px;border-radius:999px}
  .dv-live i{width:7px;height:7px;border-radius:50%;background:#fff;animation:dvp 1s ease-in-out infinite}
  .dv-live.off{background:var(--surface-2);color:var(--muted)}.dv-live.off i{animation:none;background:var(--muted)}
  .dv-sub{flex:1;min-width:0;font-size:.8125rem;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .dv-tabs{display:flex;gap:6px;overflow-x:auto;padding-bottom:8px;scrollbar-width:none}
  .dv-tab{flex:none;display:flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;border:1px solid var(--line);background:var(--surface);font:inherit;font-size:.8125rem;color:var(--fg);cursor:pointer;min-height:0}
  .dv-tab.on{background:var(--hero);color:var(--hero-fg);border-color:var(--hero)}
  .dv-tab .d{width:8px;height:8px;border-radius:50%;background:var(--muted)}.dv-tab .d.run{background:#3fcf9b;animation:dvp 1s infinite}.dv-tab .d.ok{background:#3fcf9b}.dv-tab .d.ko{background:#e8782f}
  .dv-chef{font-size:.8125rem;color:var(--muted);margin:0 2px 8px;min-height:1.2em}
  .dv-chef b{color:var(--fg)}
  .dv-grid{flex:1;min-height:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
  @media (max-width:820px){.dv-grid{grid-template-columns:1fr;overflow:auto}.dv-lane{min-height:300px}}
  .dv-lane{display:flex;flex-direction:column;min-height:0;border-radius:18px;background:var(--surface);border:1px solid var(--line);overflow:hidden}
  .dv-lh{display:flex;align-items:center;gap:10px;padding:10px 12px;border-bottom:1px solid var(--line)}
  .dv-av{flex:none;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent);font-size:1.05rem;position:relative}
  .dv-lane.run .dv-av::after{content:"";position:absolute;inset:-4px;border-radius:50%;border:2px solid var(--accent);opacity:.6;animation:dvr 1.4s ease-out infinite}
  .dv-lh .tx{flex:1;min-width:0;display:flex;flex-direction:column}.dv-lh b{font-size:1rem}
  .dv-lh small{font-size:.8125rem;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .dv-st{flex:none;font-size:.75rem;font-weight:700;padding:2px 8px;border-radius:999px;background:var(--surface-2);color:var(--muted)}
  .dv-lane.run .dv-st{background:var(--accent-soft);color:var(--accent)}.dv-lane.ok .dv-st{background:var(--accent);color:var(--accent-ink)}.dv-lane.ko .dv-st{background:var(--warn-bg);color:var(--warn-fg)}
  .dv-paper{flex:1;min-height:0;overflow:auto;margin:10px;padding:16px 16px 22px;border-radius:6px;background:#fff;color:#1b1f24;box-shadow:0 2px 10px rgba(0,0,0,.12);font:13px/1.5 Georgia,"Times New Roman",serif;scroll-behavior:smooth}
  .dv-paper p{margin:0 0 8px}.dv-paper .gap{height:6px}
  .dv-paper.cv{font:12px/1.45 system-ui,sans-serif}
  .dv-paper .nm{font-size:1.35em;font-weight:800}.dv-paper .ti{color:#1d4f91;font-weight:700;margin-bottom:2px}.dv-paper .ct{color:#5b6470;font-size:.92em}
  .dv-paper .h{color:#1d4f91;font-weight:800;border-bottom:1px solid #bed0e6;margin:10px 0 4px;letter-spacing:.03em}
  .dv-paper .ro{font-weight:700;margin-top:6px}.dv-paper .or{font-style:italic;color:#5b6470}.dv-paper .li{padding-left:12px;position:relative}.dv-paper .li::before{content:"•";position:absolute;left:2px}
  .dv-paper .kv b{font-weight:700}
  .dv-caret{display:inline-block;width:2px;height:1.05em;background:#1d4f91;vertical-align:-2px;margin-left:1px;animation:dvc .8s steps(1) infinite}
  .dv-empty{flex:1;display:grid;place-items:center;text-align:center;padding:16px;color:var(--muted);font-size:.875rem}
  .dv-dots::after{content:"";animation:dvd 1.2s steps(4) infinite}
  .dv-steps{flex:1;min-height:0;overflow:auto;list-style:none;margin:0;padding:10px 12px;display:flex;flex-direction:column;gap:2px}
  .dv-steps li{display:flex;gap:10px;align-items:flex-start;padding:6px 4px;font-size:.875rem;line-height:1.35;animation:dvin .35s ease-out}
  .dv-steps .m{flex:none;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:.75rem;font-weight:800;background:var(--surface-2);color:var(--muted)}
  .dv-steps li.ok .m{background:var(--accent);color:var(--accent-ink)}
  .dv-steps li.run .m{background:var(--accent-soft);color:var(--accent);animation:dvp 1s infinite}
  .dv-steps li.ko .m{background:#e8782f;color:#fff}
  .dv-steps li.nx{color:var(--muted);opacity:.6;animation:none}
  .dv-steps li .h{font-size:.75rem;color:var(--muted);margin-left:auto;flex:none}
  .dv-steps .pj{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px}
  .dv-steps .pj span{font-size:.75rem;padding:2px 8px;border-radius:8px;background:var(--surface-2);border:1px solid var(--line)}
  .dv-end{margin:6px 12px 12px;padding:12px;border-radius:12px;text-align:center;font-weight:700}
  .dv-end.ok{background:var(--accent);color:var(--accent-ink);font-size:1rem;animation:dvin .5s ease-out}
  .dv-end.ko{background:var(--warn-bg);color:var(--warn-fg);font-weight:600;font-size:.875rem}
  .dv-foot{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;padding-top:10px}
  .dv-none{margin:auto;text-align:center;max-width:420px;display:flex;flex-direction:column;gap:10px;align-items:center;color:var(--muted)}
  .dv-none .big{font-size:2.4rem}
  .ag-direct{display:flex;align-items:center;gap:10px;width:100%;margin:0 0 10px;padding:10px 14px;border-radius:12px;border:1px solid var(--line);background:var(--surface);color:var(--fg);font:inherit;cursor:pointer;text-align:left}
  .ag-voir{display:inline-flex;align-items:center;gap:6px;min-height:44px}
  .ag-direct .tx{flex:1;display:flex;flex-direction:column}.ag-direct small{color:var(--muted);font-size:.8125rem}
  /* ---- Bureau : toutes les candidatures à la fois, un curseur par agent ---- */
  .bu-stats{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 10px}
  .bu-stats span{font-size:.8rem;padding:4px 10px;border-radius:99px;background:var(--surface);border:1px solid var(--line)}
  .bu-stats b{font-size:.95rem}
  .bu-wall{flex:none;display:flex;flex-direction:column;gap:12px;padding-bottom:6px}
  .bu-row{border-radius:18px;background:var(--surface);border:1px solid var(--line);padding:10px;cursor:pointer;position:relative}
  .bu-row.ok{border-color:var(--accent)}.bu-row.ko{border-color:#e8782f}
  .bu-rh{display:flex;align-items:center;gap:8px;margin:0 2px 8px;min-width:0}
  .bu-rh b{font-size:.95rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.bu-rh small{color:var(--muted);font-size:.8rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0}
  .bu-rh .tm{flex:none;font-variant-numeric:tabular-nums;font-size:.78rem;font-weight:700;padding:2px 8px;border-radius:99px;background:var(--surface-2)}
  .bu-win{display:grid;grid-template-columns:1fr 1fr 1.5fr;gap:8px}
  @media (max-width:700px){.bu-win{grid-template-columns:1fr 1fr}.bu-win .bu-br{grid-column:1/-1}}
  .bu-w{position:relative;height:170px;border-radius:10px;overflow:hidden;background:#fff;color:#1b1f24;box-shadow:0 1px 6px rgba(0,0,0,.18)}
  .bu-w .bar{height:20px;display:flex;align-items:center;gap:4px;padding:0 7px;background:#e9edf2;font:600 9.5px system-ui;color:#5b6470;white-space:nowrap;overflow:hidden}
  .bu-w .bar i{width:6px;height:6px;border-radius:50%;background:#c9cfd6;flex:none}
  .bu-w .bar span{overflow:hidden;text-overflow:ellipsis;margin-left:3px}
  .bu-w .pg{position:absolute;inset:20px 0 0;overflow:hidden;padding:7px 8px;font:7.5px/1.4 Georgia,serif}
  .bu-w .pg.cv{font:7px/1.35 system-ui,sans-serif}
  .bu-w .pg p{margin:0 0 4px}.bu-w .pg .gap{height:3px}
  .bu-w .pg .nm{font-size:1.3em;font-weight:800}.bu-w .pg .ti{color:#1d4f91;font-weight:700}.bu-w .pg .h{color:#1d4f91;font-weight:800;border-bottom:1px solid #bed0e6;margin:4px 0 2px}.bu-w .pg .ro{font-weight:700}.bu-w .pg .or{font-style:italic;color:#5b6470}
  .bu-w .vide{position:absolute;inset:20px 0 0;display:grid;place-items:center;font:600 10px system-ui;color:#8a939d;text-align:center;padding:8px}
  .bu-w .vide.hs{color:#1b1f24;font-size:12px;line-height:1.4;padding:8px 18px}
  .bu-w[data-dv="prendre"]{cursor:pointer}
  .bu-w[data-dv="prendre"] .pg{padding-bottom:52px}
  .bu-prendre{position:absolute;right:6px;bottom:6px;z-index:4;min-height:44px;padding:8px 14px;border:0;border-radius:999px;background:#f2a65a;color:#2a1700;font:800 13px system-ui;box-shadow:0 2px 8px rgba(0,0,0,.28);cursor:pointer}
  .bu-cap{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:top center;background:#fff}
  .bu-w .pg:has(.bu-cap){padding:0}
  .bu-w.bu-br:has(.bu-cap){height:auto;aspect-ratio:1/1.03}.bu-w[data-dv="prendre"] .pg:has(.bu-cap){padding-bottom:0}
  .bu-f{font:9px system-ui;display:flex;flex-direction:column;gap:5px;padding:8px 10px}
  .bu-gm .pg{padding:0;font:8px/1.4 system-ui,sans-serif}
  .gm{position:absolute;inset:0;display:flex;flex-direction:column}
  .gm-h{background:#404a57;color:#fff;font:700 9px system-ui;padding:4px 8px}
  .gm-l{display:flex;gap:6px;padding:3px 8px;border-bottom:1px solid #e3e7ec;font-size:8.5px;white-space:nowrap;overflow:hidden}.gm-l span{color:#8a939d;flex:none;width:30px}.gm-l b{font-weight:600;overflow:hidden;text-overflow:ellipsis}
  .gm-b{flex:1;overflow:hidden;padding:5px 8px;font:7.5px/1.4 system-ui,sans-serif}.gm-b p{margin:0 0 3px}
  .gm-f{display:flex;flex-wrap:wrap;gap:4px;align-items:center;padding:4px 8px;border-top:1px solid #e3e7ec}
  .gm-pj{font-size:7.5px;padding:1px 6px;border-radius:99px;background:#eef2f7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:45%}
  .gm-send{margin-left:auto;padding:3px 12px;border-radius:99px;background:#0b57d0;color:#fff;font-weight:700;font-size:8.5px}
  .gm-ok{position:absolute;inset:auto 0 30px;text-align:center;color:#12a37a;font:800 13px system-ui;text-shadow:0 0 6px #fff}
  .bu-f .t{font-weight:800;font-size:10.5px;color:#1d4f91;margin-bottom:2px}
  .bu-f label{display:flex;flex-direction:column;gap:1px;color:#5b6470;font-size:8px}
  .bu-f .in{height:15px;border:1px solid #cfd6de;border-radius:4px;padding:0 5px;display:flex;align-items:center;color:#1b1f24;font-size:9px;white-space:nowrap;overflow:hidden;background:#fff}
  .bu-f .in.on{border-color:var(--cc,#2f6fde);box-shadow:0 0 0 2px color-mix(in srgb,var(--cc,#2f6fde) 25%,transparent)}
  .bu-f .btn{align-self:flex-start;margin-top:2px;padding:3px 10px;border-radius:5px;background:#1d4f91;color:#fff;font-weight:700;font-size:9px}
  .bu-f .ok{margin:auto;text-align:center;color:#12a37a;font-weight:800;font-size:13px;padding-top:30px}
  .bu-f .lock{margin:16px auto 0;text-align:center;color:#1b1f24;font-weight:700;font-size:10px;display:flex;flex-direction:column;gap:6px;align-items:center}
  .bu-f .lock em{font-style:normal;font-weight:600;color:#9f4a12}
  .bu-cur{position:absolute;left:10px;top:30px;z-index:3;pointer-events:none;transition:left .45s ease,top .45s ease;display:flex;align-items:flex-start}
  .bu-cur svg{width:15px;height:15px;flex:none;filter:drop-shadow(0 1px 1px rgba(0,0,0,.35))}
  .bu-cur span{margin:9px 0 0 -2px;padding:1px 6px;border-radius:99px;color:#fff;font:700 8.5px system-ui;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.3)}
  .bu-cur.idle{opacity:.55}
  .bu-cur.wait span::after{content:" · attend";font-weight:600}
  .bu-confetti{position:absolute;inset:0;pointer-events:none;overflow:hidden;border-radius:18px}
  .bu-confetti i{position:absolute;top:-8px;width:6px;height:9px;border-radius:2px;animation:bucf 1.6s ease-in forwards}
  @keyframes bucf{to{transform:translateY(240px) rotate(540deg);opacity:0}}

  /* ---- iPhone : la liste, puis le détail (choix de Tullio, 24/12) ---- */
  .dv-live.toi{background:#f2a65a;color:#2a1700}.dv-live.toi i{background:#2a1700;animation:none}
  .tl-ov .dv-top{flex-wrap:nowrap}.tl-ov .dv-top h2{flex:1;min-width:0;font-size:1.375rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .tl-h{margin:2px 2px 2px;font:700 1.375rem/1.15 var(--display)}
  .tl-sub .tm{white-space:nowrap}
  .tl-sub{font-size:.875rem;color:var(--muted);margin:-2px 2px 12px}.tl-sub b{color:var(--fg)}
  .tl-scroll{flex:1;min-height:0;overflow:auto;margin:0 -14px;padding:0 14px 8px}
  .tl-stop{border-radius:18px;background:var(--warn-bg);border:1px solid color-mix(in srgb,var(--warn-fg) 35%,transparent);padding:14px;margin:0 0 14px}
  .tl-stop .t{font:700 1rem/1.25 var(--display);color:var(--warn-fg);margin-bottom:4px}
  .tl-stop p{margin:0 0 10px;font-size:.875rem;line-height:1.4}
  .tl-stop .btn,.tl-stop button{width:100%;background:#f2a65a;border-color:#f2a65a;color:#2a1700;font-weight:700;padding:11px 14px;border-radius:12px}
  .tl-stop[data-dv]{cursor:pointer}.tl-stop .tap{display:block;font-size:.8125rem;color:var(--warn-fg);opacity:.8;margin:-4px 0 10px}
  /* Fenêtre « À toi » (24/12, Tullio) : on touche l'arrêt, une fenêtre monte du bas (comme « Partager » sur Instagram) */
  .ts-fond{position:fixed;inset:0;z-index:50;background:rgba(10,20,30,.42);display:flex;align-items:flex-end;justify-content:center;animation:tsf .2s ease-out}
  .ts-feuille{width:100%;max-width:560px;max-height:88vh;overflow:auto;background:var(--surface);color:var(--fg);border-radius:18px 18px 0 0;padding:10px 18px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 -10px 30px rgba(0,0,0,.22);animation:tsm .26s cubic-bezier(.2,.9,.3,1.1)}
  .ts-poignee{width:42px;height:5px;border-radius:999px;background:var(--line);margin:0 auto 12px}
  .ts-tag{display:inline-block;background:#f2a65a;color:#2a1700;font-weight:800;font-size:.75rem;letter-spacing:.06em;padding:3px 9px;border-radius:999px}
  .ts-feuille h3{margin:8px 0 2px;font:700 1.375rem/1.2 var(--display)}
  .ts-feuille .ts-poste{color:var(--muted);font-size:.875rem;margin:0 0 12px}
  .ts-quoi{background:var(--warn-bg);color:var(--fg);border-radius:18px;padding:12px 14px;font-size:1rem;line-height:1.45;margin:0 0 12px}
  .ts-quoi small{display:block;color:var(--warn-fg);margin-top:6px;font-size:.8125rem}
  .ts-feuille .ts-go{display:block;width:100%;text-align:center;text-decoration:none;min-height:54px;padding:14px;border:0;border-radius:18px;background:#f2a65a;color:#2a1700;font-family:inherit;font-weight:800;font-size:1rem;line-height:1.2;margin:0 0 8px;box-sizing:border-box;cursor:pointer}
  .ts-feuille .ts-2{display:block;width:100%;text-align:center;text-decoration:none;min-height:48px;padding:12px;border-radius:12px;background:transparent;border:1px solid var(--line);color:var(--fg);font-family:inherit;font-weight:600;font-size:1rem;line-height:1.2;margin:0 0 8px;box-sizing:border-box;cursor:pointer}
  .ts-feuille .ts-aide{font-size:.8125rem;color:var(--muted);line-height:1.4;margin:2px 2px 10px}
  .ts-feuille .ts-lbl{display:block;font-size:.875rem;font-weight:600;margin:6px 2px 4px}
  .ts-feuille .ts-adr{display:block;width:100%;box-sizing:border-box;font:inherit;font-size:16px;padding:11px 12px;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--fg);margin:0 0 4px}
  .ts-feuille .ts-non{display:block;margin:4px auto 0;background:none;border:0;color:var(--muted);font-family:inherit;font-weight:600;font-size:.875rem;padding:10px 16px;cursor:pointer}
  @keyframes tsf{from{opacity:0}to{opacity:1}}@keyframes tsm{from{transform:translateY(100%)}to{transform:none}}
  .bu-stops{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px;margin:0 0 6px}.bu-stops .tl-stop{margin:0}
  .tl-sec{font-size:.75rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin:4px 2px 8px}
  .tl-row{display:flex;gap:12px;align-items:center;width:100%;margin:0 0 10px;padding:12px 14px;border-radius:18px;background:var(--surface);border:1px solid var(--line);font:inherit;color:var(--fg);text-align:left;cursor:pointer}
  .tl-row.ko{border-color:color-mix(in srgb,#f2a65a 55%,var(--line))}
  .tl-ring{flex:none;width:46px;height:46px;border-radius:50%;display:grid;place-items:center}
  .tl-ring span{width:36px;height:36px;border-radius:50%;background:var(--surface);display:grid;place-items:center;font-size:.75rem;font-weight:800}
  .tl-row .tx{flex:1;min-width:0;display:flex;flex-direction:column}.tl-row b{font:700 1rem/1.2 var(--display)}
  .tl-row small{color:var(--muted);font-size:.8125rem;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .tl-row .st{font-size:.875rem;margin-top:3px;line-height:1.3}.tl-row .st.run,.tl-row .st.ok{color:var(--accent)}.tl-row .st.ko{color:var(--warn-fg)}.tl-row .st.wait,.tl-row .st.stop{color:var(--muted)}
  .tl-row .ch{color:var(--muted);font-size:1.3rem}
  .tl-prog{display:flex;gap:4px;margin:0 2px}.tl-prog i{flex:1;height:6px;border-radius:8px;background:var(--surface-2)}.tl-prog i.ok{background:var(--accent)}.tl-prog i.run{background:linear-gradient(90deg,var(--accent) 50%,var(--surface-2) 50%)}.tl-prog i.ko{background:#f2a65a}
  .tl-pl{display:flex;justify-content:space-between;gap:8px;font-size:.8125rem;color:var(--muted);margin:6px 2px 12px}
  .tl-seg{display:flex;padding:4px;background:var(--surface);border:1px solid var(--line);border-radius:12px;margin:0 0 12px}
  .tl-seg button{flex:1;border:0;background:transparent;padding:8px 2px;border-radius:12px;font-size:.875rem;font-weight:600;color:var(--muted);min-height:0}
  .tl-seg button.on{background:var(--bg);color:var(--fg);box-shadow:0 1px 3px rgb(0 0 0 / .15)}
  .tl-scroll{display:flex;flex-direction:column}.tl-scroll>*{flex:none}
  .tl-view{display:flex;flex-direction:column;flex:1 0 auto}.tl-view>.dv-paper,.tl-view>.bu-w{flex:1 0 auto}
  .tl-view .dv-paper{margin:0;flex:none;min-height:340px;font-size:14px}
  .tl-view .dv-paper.cv{font-size:13px}
  .tl-view .dv-lane{min-height:0}.tl-view .dv-steps{overflow:visible}
  .tl-view .bu-w{height:auto;min-height:340px;border-radius:14px}
  .tl-view .bu-w .bar{height:30px;font-size:12.5px;gap:5px;padding:0 10px}.tl-view .bu-w .bar i{width:8px;height:8px}
  .tl-view .bu-w .pg{position:relative;inset:auto;min-height:310px}
  /* la vraie page tient entière dans la largeur du téléphone, sans zone blanche dessous */
  .tl-view .bu-w.bu-br:has(.bu-cap){flex:none;width:100%;min-height:0;aspect-ratio:auto}.tl-view .bu-w .pg:has(.bu-cap){min-height:0}.tl-view .bu-w.bu-br:has(.vide){flex:none;min-height:0;height:auto}.tl-view .bu-w.bu-br .pg:has(.vide){min-height:0}
  .tl-view .bu-cap{position:static;display:block;height:auto;object-fit:contain}
  .tl-view .bu-w:has(.bu-cap) .bu-prendre{position:static;display:block;width:calc(100% - 20px);margin:10px;min-height:48px;font-size:15px;box-shadow:none}
  .tl-suit{list-style:none;margin:12px 2px 0;padding:0;font-size:.9375rem;line-height:1.4}.tl-suit li{display:flex;gap:10px;padding:5px 0;color:var(--muted)}.tl-suit li:first-child{color:var(--fg);font-weight:700}.tl-suit time{flex:none;font-weight:400;font-variant-numeric:tabular-nums;color:var(--muted)}
  .tl-view .bu-f{font-size:13px;gap:9px;padding:12px 14px 14px}.tl-view .bu-f .t{font-size:15px}
  .tl-view .bu-f label{font-size:12.5px;gap:3px}.tl-view .bu-f .in{height:32px;font-size:14px;border-radius:7px;padding:0 10px}
  .tl-view .bu-f .btn{font-size:13px;padding:7px 14px}.tl-view .bu-f .ok{font-size:17px}.tl-view .bu-f .lock{font-size:14px}
  .tl-view .bu-w .vide{position:relative;inset:auto;min-height:310px;font-size:14px}.tl-view .bu-br .vide{min-height:180px}.tl-view .bu-w .vide.hs{font-size:15px}
  .tl-view .bu-cur span{font-size:11px;padding:2px 8px}.tl-view .bu-cur svg{width:18px;height:18px}
  .tl-view .gm-h,.tl-view .gm-l,.tl-view .gm-send,.tl-view .gm-pj{font-size:12px}.tl-view .gm-b{font-size:13px}.tl-view .gm{position:relative;min-height:310px}
  .tl-empty{padding:40px 16px;text-align:center;color:var(--muted)}
  .dv-back{flex:none}
  .dv-prep{padding:4px 2px}.dv-pq{margin:0 0 14px;font:700 1.0625rem/1.35 var(--display)}.dv-prep .live-steps{gap:12px}.dv-prep .live-steps li{font-size:.9375rem}.dv-prep .dt.stream{max-height:230px}
  @keyframes dvp{50%{opacity:.35}}@keyframes dvc{50%{opacity:0}}@keyframes dvr{from{transform:scale(.85);opacity:.7}to{transform:scale(1.25);opacity:0}}
  @keyframes dvd{0%{content:""}25%{content:"."}50%{content:".."}75%{content:"..."}}
  @keyframes dvin{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
  `;
  const stEl = document.createElement("style"); stEl.textContent = css; document.head.appendChild(stEl);

  const ready = () => !!(typeof state !== "undefined" && state && state.loaded && state.db);
  const E = (s) => (typeof esc === "function" ? esc(s) : String(s ?? ""));
  const hm = (iso) => { try { return new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };
  const ago = (iso) => (iso ? Date.now() - new Date(iso).getTime() : Infinity);
  let directs = {}; // id de candidature -> doc direct/<id>
  let passage = null; // demandes/envois.passage
  let open = false, sel = null, vue = "bureau";

  /* Étapes de l'agent Candidature (n = numéro écrit par l'agent) */
  const ETAPES_DC = ["Ouvre le lien du dossier", "Dépose ton CV adapté", "Lance l'analyse du CV", "Corrige et complète chaque section", "Enregistre le dossier", "Répond au recruteur"];
  const ETAPES = ["Ouvre l'annonce", "Clique sur « Postuler »", "Remplit tes informations", "Télécharge ton CV et ta lettre", "Importe les documents dans le formulaire", "Répond aux questions", "Envoie la candidature"];

  /* ---------- Ce qu'on montre ---------- */
  function items() {
    if (!ready()) return [];
    const L = [];
    state.cands.forEach((c) => {
      const part = window.jobelloDemarre?.(c), d = directs[c.id]; // 30/12/2026 : l'agent démarre, montré au travail sans attendre son premier signe
      const e = part ? { ...c.envoi, statut: "en_cours", debut: part.debut, etape: part.etape, fin: "", raison: "", action: "", attente: null } : c.envoi || {};
      // Dossier de compétences d'un prestataire, rempli par Claude (tâche « Dossiers de compétences ») : montré comme un envoi en cours,
      // même si la candidature est déjà en entretien (sinon l'écran la cache).
      const dc = c.dossierCompetences || {};
      if (d && dc.statut && /^dossier/i.test(d.poste || "")) {
        const fait = dc.statut === "fait", bloque = ["bloque", "cv_a_deposer"].includes(dc.statut);
        const vivantDC = fait ? ago(dc.reponseEnvoyeeLe || d.fin || d.majLe) < FINI_MS : ago(d.majLe) < 3 * 3600e3;
        if (vivantDC) {
          const e2 = { statut: fait ? "envoyee" : bloque ? "bloquee" : "en_cours", debut: dc.enCoursLe || (d.journal && d.journal[0] && d.journal[0].le) || d.majLe, fin: fait ? dc.reponseEnvoyeeLe || d.fin || d.majLe : "", via: dc.plateforme || "", raison: dc.raison || (dc.statut === "cv_a_deposer" ? "Dépose ton CV dans la case d'import" : ""), page: dc.pageAFinir || dc.lien };
          L.push({ id: c.id, dc: true, c: { ...c, statut: fait ? c.statut : "a_envoyer", poste: d.poste || c.poste, lien: dc.lien || c.lien, lettre: null, cvAdapte: null, canal: "dossier", contact: dc.a || c.contact, messageCandidature: (d.lettre && d.lettre.texte) || "" }, e: e2, d });
        }
        return;
      }
      // En cours : seulement si les agents écrivent encore (ou attendent leur départ). Fini : visible 30 min, puis l'écran se vide.
      const enAttente = e.auto !== false && ["en_cours", "valide", "a_valider"].includes(e.statut) && c.statut === "a_envoyer" && !fige({ c, e, d: d || {} });
      // Arrêtée et qui attend Tullio (questions, connexion…) : reste à l'écran tant qu'il n'a pas agi (avant : disparaissait au bout de 30 min sans rien dire)
      const aToi = e.auto !== false && c.statut === "a_envoyer" && (e.statut === "bloquee" || (e.statut === "en_cours" && fige({ c, e, d: d || {} }))) && ago(e.fin || e.debut || (d && d.majLe)) < 3 * 864e5;
      // 26/12/2026 : les pauses restent visibles ; 27/12 : une envoyée reste 2 h (avant : jusqu'au lendemain soir), puis sort de la liste
      const garde = e.auto !== false && ((e.statut === "envoyee" && ago(e.fin) < 2 * 3600e3) || (e.statut === "pause" && c.statut === "a_envoyer") || (e.statut === "bloquee" && ["navigateur", "claude"].includes(e.action) && c.statut === "a_envoyer"));
      const vivant = garde || enAttente || aToi || ago(e.fin) < FINI_MS || (d && ago(d.majLe || d.fin) < FINI_MS && !finie(c, e));
      if (!d && !((e.auto || garde) && vivant)) return;
      if (!vivant) return;
      // 27/12/2026 (Bichat) : une offre abandonnée sort tout de suite de « Mes agents », jamais montrée comme faite ou envoyée
      if (c.statut === "abandon") return;
      // Annulée (offre expirée…) : on la montre 30 min avec sa raison, puis elle sort de l'écran
      if (e.statut === "annulee" && ago(e.fin || (d && d.majLe)) > 30 * 60e3) return;
      L.push({ id: c.id, c, e, d: d || {} });
    });
    (state.demandes?.liste || []).filter((x) => x.auto && x.statut === "en_attente" && !x.candidature).forEach((x) => L.push({ id: "q:" + x.url, file: x, c: { entreprise: x.offre?.entreprise, poste: x.offre?.titre }, e: {}, d: {} }));
    // offres gardées au tri dont le dossier s'écrit dans l'appli (postuler.js)
    ((window.jobelloEnPreparation && window.jobelloEnPreparation()) || []).forEach((x) => L.push({ id: "g:" + x.url, file: x, prep: true, encours: x.encours, attente: x.attente, relire: x.relire, c: { entreprise: x.offre.entreprise, poste: x.offre.titre }, e: {}, d: {} }));
    const rang = (x) => (x.file ? 3 : x.e.statut === "en_cours" ? 0 : ["valide", "a_valider"].includes(x.e.statut) ? 1 : 2);
    return L.sort((a, b) => rang(a) - rang(b) || ago(a.d.majLe || a.e.debut || a.e.fin) - ago(b.d.majLe || b.e.debut || b.e.fin));
  }
  const FINI_MS = 30 * 60e3;
  const enPause = (x) => !x.file && x.e.statut === "pause";
  const exclueX = (x) => !!window.jobelloExclue?.(x.c);
  // « en pause » = ce que « Tout reprendre » reprendrait (postuler.js) ; les autres pauses sont « mises de côté »
  const reprise = (x) => enPause(x) && !!window.jobelloReprenable?.(state.cands.find((c) => c.id === x.id));
  const deCote = (x) => enPause(x) && !reprise(x);
  const quandParti = (iso) => (iso ? " le " + new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) + " à " + hm(iso) : "");
  // candidature déjà au bout (envoyée, annulée, refusée…) : plus rien ne travaille dessus
  const finie = (c, e) => e.statut === "envoyee" || e.statut === "annulee" || e.statut === "pause" || (c.statut && c.statut !== "a_envoyer");
  // « en cours » resté coincé : le passage des agents est terminé depuis, ou plus rien n'a bougé depuis 45 min
  const fige = (x) => {
    if (x.e.statut !== "en_cours") return false;
    const bouge = Math.min(ago(x.d.majLe), ago(x.e.debut));
    if (!x.dc && passage && /termin/i.test(passage.texte || "") && passage.le && x.e.debut && new Date(passage.le) > new Date(x.d.majLe || x.e.debut)) return true;
    return bouge > 45 * 60e3;
  };
  /* 26/12/2026 : le site refuse notre serveur, la candidature attend le Chrome de la personne (coachplus.js) */
  const attendChrome = (x) => !x.file && x.c.statut === "a_envoyer" && !!window.jobelloAttendChrome?.(x.e);
  const auNavigateur = (x) => x.e.statut === "bloquee" && x.e.action === "navigateur";
  /* 30/12/2026 (Tullio, Safran) : ce site a refusé notre serveur (il y a moins d'une semaine) : la fenêtre du serveur ne l'ouvrira pas.
     envoi.refusServeur est noté par le serveur et vaut aussi après un passage du Chrome de la personne. */
  const refus = (x) => {
    const e = x.e, r = e.refusServeur;
    if (["bloquee", "pause"].includes(e.statut) && (e.action === "navigateur" || /refuse notre serveur/i.test(e.raison || ""))) return true;
    if (!r || !r.hote || ago(r.le) > 7 * 864e5) return false;
    try { const h = new URL(x.c.lienPostuler || e.lienOffre || x.c.lien).hostname; return h === r.hote || h.endsWith("." + r.hote); } catch { return false; }
  };
  const etatOf = (x) => x.file ? "wait" : x.e.statut === "annulee" || x.e.statut === "pause" || x.c.statut === "abandon" ? "stop" : x.e.statut === "envoyee" || (x.c.statut && x.c.statut !== "a_envoyer") ? "ok" : attendChrome(x) ? "wait" : x.e.statut === "bloquee" || fige(x) ? "ko" : x.e.statut === "en_cours" ? "run" : "wait";
  const docOf = (id) => id && state.docs.find((d) => d.id === id);
  const jr = (x, qui) => (x.d.journal || []).filter((j) => j.qui === qui);

  function laneTexte(x, kind) {
    const fin = kind === "lettre" ? docOf(x.c.lettre) : docOf(x.c.cvAdapte);
    const live = x.d[kind] || {};
    if (fin && (fin.contenu || "").trim()) return { texte: fin.contenu, fini: true, le: fin.updatedAt || fin.createdAt };
    if (live.texte) return { texte: live.texte, fini: !!live.fini, le: x.d.majLe };
    return { texte: "", fini: false };
  }

  /* ---------- Machine à écrire ---------- */
  const shown = {}; // clé -> nombre de caractères affichés
  const cible = {}; // clé -> { texte, type, fini }
  function paperHTML(texte, type, n, fini) {
    const t = texte.slice(0, n), caret = n < texte.length || !fini ? '<span class="dv-caret"></span>' : "";
    if (type !== "cv") return t.split("\n").map((l) => l.trim() ? `<p>${E(l)}</p>` : '<div class="gap"></div>').join("").replace(/(<\/p>|<div class="gap"><\/div>)$/, (m) => (m === "</p>" ? caret + "</p>" : m + caret)) || caret;
    const blocks = typeof docBlocks === "function" ? docBlocks(t, "cv") : t.split("\n").map((l) => ({ k: "p", t: l }));
    const cls = { name: "nm", title: "ti", contact: "ct", h: "h", role: "ro", org: "or", li: "li", desc: "or", p: "", line: "", kv: "kv" };
    const nomk = (s) => String(s || "").replace(/\*\*|__|(^|\s)_|_(\s|$)/g, "$1$2");
    return blocks.filter((b) => b.k !== "gap").map((b) => `<div class="${cls[b.k] || ""}">${b.k === "kv" ? `<b>${E(nomk(b.a))}</b> · ` : ""}${E(nomk(b.t))}</div>`).join("") + caret;
  }
  function tick() {
    if (!open) return;
    const avance = {};
    document.querySelectorAll("#dv-ov .dv-paper[data-k], #dv-ov .dv-paper-mini[data-k]").forEach((el) => {
      const k = el.dataset.k, c = cible[k]; if (!c) return;
      const tot = c.texte.length;
      if (!(k in avance)) { const n0 = Math.min(shown[k] ?? 0, tot); avance[k] = n0 >= tot ? n0 : Math.min(tot, n0 + Math.max(3, Math.ceil((tot - n0) / 90))); shown[k] = avance[k]; }
      const n = avance[k];
      if (n >= tot && el.dataset.done === String(tot) + c.fini) return;
      el.dataset.done = n >= tot ? String(tot) + c.fini : "";
      el.innerHTML = paperHTML(c.texte, c.type, n, c.fini);
      if (n < tot) el.scrollTop = el.scrollHeight;
    });
  }
  setInterval(tick, 45);

  /* ---------- Dessin ---------- */
  function laneDoc(x, kind) {
    const k = x.id + ":" + kind, t = laneTexte(x, kind), J = jr(x, kind), last = J[J.length - 1];
    const nom = kind === "lettre" ? (x.dc ? "Agent Mail" : "Agent Lettre") : "Agent CV", ic = kind === "lettre" ? "✍️" : "📄";
    const etat = t.fini ? "ok" : t.texte || (last && x.e.statut === "en_cours") ? "run" : etatOf(x) === "ko" && !t.texte ? "ko" : etatOf(x) === "stop" ? "stop" : "wait";
    const sous = etat === "stop" ? (enPause(x) ? "En pause : rien ne part" : "Rien à écrire : candidature annulée") : t.fini ? (kind === "lettre" ? (x.dc ? "Mail au recruteur prêt" : "Lettre de motivation terminée") : x.dc ? "Ce qu'il met en avant dans le dossier" : "CV adapté à l'offre terminé") : last ? last.t : x.prep ? (x.relire && !x.encours ? "Annonce pas encore lisible : je réessaie" : x.encours ? "Se prépare : Claude écrit" : "Son dossier s'écrit ensuite") : x.file ? "Attend le départ des agents" : x.e.statut === "en_cours" ? (kind === "lettre" ? (x.dc ? "Écrit la réponse au recruteur" : "Lit l'annonce et relève les mots-clés") : x.dc ? "Relève ce qu'il faut mettre en avant" : "Adapte ton CV à l’offre") : "En attente";
    const st = { ok: "Terminé ✓", run: "Rédige…", ko: "Arrêté", wait: "En attente", stop: enPause(x) ? "En pause" : "Annulée" }[etat];
    if (t.texte) {
      const old = cible[k];
      // 30/12/2026 (Tullio) : un texte fini s'affiche en entier tout de suite ; il ne s'écrit sous les yeux que pendant que l'agent l'écrit
      if (t.fini) shown[k] = t.texte.length;
      // Texte réécrit (version finale différente du brouillon) : on repart de la partie commune
      else if (old && !t.texte.startsWith(old.texte.slice(0, shown[k] || 0))) { let i = 0; while (i < old.texte.length && old.texte[i] === t.texte[i]) i++; shown[k] = i; }
      cible[k] = { texte: t.texte, type: kind === "cv" ? "cv" : "lettre", fini: t.fini };
    }
    const body = t.texte ? `<div class="dv-paper${kind === "cv" ? " cv" : ""}" data-k="${E(k)}"></div>` : `<div class="dv-empty"><span>${etat === "run" ? `<span class="dv-dots">${kind === "lettre" ? "La lettre va s'écrire ici" : "Le CV va se construire ici"}</span>` : x.prep ? (kind === "lettre" ? "Ta lettre s'affichera ici quand ton dossier sera prêt." : "Ton CV s'affichera ici quand ton dossier sera prêt.") : x.file ? "Elle s'écrira ici dès que les agents partent." : "Rien à écrire pour l'instant."}</span></div>`;
    return `<section class="dv-lane ${etat}"><div class="dv-lh"><span class="dv-av">${ic}</span><span class="tx"><b>${nom}</b><small>${E(sous)}</small></span><span class="dv-st">${st}</span></div>${body}</section>`;
  }
  function lanePost(x) {
    const J = jr(x, "postuleur"), e = x.e, etat = etatOf(x);
    const maxN = J.reduce((m, j) => Math.max(m, +j.n || 0), 0);
    const lis = J.map((j, i) => { const cur = i === J.length - 1 && etat === "run"; return `<li class="${cur ? "run" : "ok"}"><span class="m">${cur ? "…" : "✓"}</span><span>${E(j.t)}${j.pj ? `<div class="pj">${[].concat(j.pj).map((f) => `<span>📎 ${E(f)}</span>`).join("")}</div>` : ""}</span><span class="h">${hm(j.le)}</span></li>`; });
    if (!J.length && (e.fichiers || []).length) lis.push(`<li class="ok"><span class="m">✓</span><span>PDF prêts à joindre<div class="pj">${e.fichiers.map((f) => `<span>📎 ${E(f.nom || f.type)}</span>`).join("")}</div></span></li>`);
    if (!J.length && e.etape && etat === "run") lis.push(`<li class="run"><span class="m">…</span><span>${E(e.etape)}</span></li>`);
    if (etat === "run" || etat === "wait") (x.dc ? ETAPES_DC : ETAPES).forEach((t, i) => { if (i + 1 > maxN && (J.length || !e.etape || i > 0)) lis.push(`<li class="nx"><span class="m">${i + 1}</span><span>${E(t)}</span></li>`); });
    const last = J[J.length - 1];
    const sous = etat === "stop" && enPause(x) ? "En pause : rien ne part tant que tu ne la reprends pas" : etat === "stop" ? "Annulée : " + (e.raison || "les agents ne l'envoient pas").replace(/[.\s]+$/, "") : etat === "ok" ? (x.dc ? "Dossier de compétences enregistré" : "Candidature envoyée") + (e.via ? " via " + e.via : "") : etat === "ko" ? "S'est arrêté : il a besoin de toi" : etat === "run" ? (last ? last.t : e.etape || "Ouvre l'offre dans Chrome") : x.file ? "Attend le départ des agents" : e.statut === "a_valider" ? "Attend ton OK" : "Prête, attend le prochain passage";
    const st = { ok: x.dc ? "Enregistré ✓" : "Envoyée ✓", run: x.dc ? "Remplit…" : "Postule…", ko: "À toi", wait: "En attente", stop: enPause(x) ? "En pause" : "Annulée" }[etat];
    const fin = etat === "ok" ? `<div class="dv-end ok">🎉 ${x.dc ? "Dossier enregistré et recruteur prévenu" : "Candidature envoyée"}${e.fin ? " à " + hm(e.fin) : ""}</div>` : etat === "ko" ? `<div class="dv-end ko">${E((e.raison || "L'agent n'a pas pu terminer").replace(/[.\s]+$/, ""))}.</div>` : "";
    return `<section class="dv-lane ${etat}"><div class="dv-lh"><span class="dv-av">${x.dc ? "📝" : "📨"}</span><span class="tx"><b>${x.dc ? "Agent Dossier" : "Agent Candidature"}</b><small>${E(sous)}</small></span><span class="dv-st">${st}</span></div><ul class="dv-steps">${lis.join("")}</ul>${fin}</section>`;
  }
  /* ---------- Bureau : chaque agent a son curseur, sa couleur et sa vraie tâche ---------- */
  const COUL = ["#2f6fde", "#12a37a", "#e0781f", "#b04fd6", "#d6455d", "#0f8fa6", "#c2410c", "#4f46e5"];
  const ROLES = [["cv", "CV"], ["lettre", "Lettre"], ["connexion", "Connexion"], ["postuleur", "Remplissage"]];
  function agentsOf(x, i) {
    const A = x.d.agents || {}, out = {};
    ROLES.forEach(([r], j) => { const a = A[r] || {}, n = +a.n || i * 4 + j + 1; out[r] = { n, c: a.couleur || COUL[(n - 1) % COUL.length] }; });
    return out;
  }
  const ARROW = (c) => `<svg viewBox="0 0 24 24"><path d="M4 2l6.5 19 2.6-7.6L21 11z" fill="${c}" stroke="#fff" stroke-width="1.8"/></svg>`;
  const curHTML = (a, lab, cls) => `<div class="bu-cur ${cls || ""}" data-cur><div style="display:flex">${ARROW(a.c)}<span style="background:${a.c}">Agent ${a.n} · ${lab}</span></div></div>`;
  const dureeTxt = (ms) => { const s = Math.max(0, Math.round(ms / 1000)), m = Math.floor(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${m} min ${String(s % 60).padStart(2, "0")} s`; };
  const profilChamps = () => { const p = (typeof state !== "undefined" && state.profil) || {}, [pr, ...no] = String(p.nom || "").split(" "); return [["Prénom", pr], ["Nom", no.join(" ")], ["E-mail", p.email || ""], ["Téléphone", p.telephone || ""], ["Ville", p.ville || p.mobilite || ""]]; };
  /* Ce que montre la fenêtre du navigateur : l'étape réelle de l'agent (journal), les champs vraiment remplis */
  function brState(x) {
    const e = x.e, t0 = e.statut === "en_cours" && e.debut ? new Date(e.debut).getTime() - 5e3 : 0;
    // Reprise : on ne rejoue pas l'ancien passage (ex. « S'arrête : 2 questions » de 12 h 05 quand l'agent repart à 12 h 52)
    const J = (x.d.journal || []).filter((j) => (j.qui === "postuleur" || j.qui === "connexion") && (!t0 || new Date(j.le).getTime() >= t0)), last = J[J.length - 1] || { t: e.etape || "" };
    const n = J.reduce((m, j) => Math.max(m, +j.n || 0), 0), avecChamps = [...J].reverse().find((j) => Array.isArray(j.champs) && j.champs.length);
    const pj = [...J].reverse().find((j) => j.pj);
    let champs = avecChamps ? avecChamps.champs.map((c) => [c.l, c.v]) : n >= 3 ? profilChamps() : [];
    if (pj && n >= 4) champs = champs.concat([].concat(pj.pj).slice(0, 2).map((f, i) => [i ? "Lettre de motivation" : "CV", "📎 " + f]));
    const site = last.site || [...J].reverse().find((j) => j.site)?.site || (() => { try { return new URL(e.page || x.c.lien || "").hostname.replace(/^www\./, ""); } catch { return "site carrière"; } })();
    const qui = e.attente || (n <= 2 && last.qui === "connexion") ? "connexion" : "postuleur";
    return { n, champs, site, qui, attente: e.attente, last };
  }
  const bro = {}; // id -> { i: champ en cours, c: caractères tapés }
  /* La VRAIE page que remplit l'agent du serveur (direct/<id>.capture, stockage privé « captures »). Lien signé court,
     redemandé quand l'image change ; la nouvelle n'est montrée qu'une fois chargée (pas de clignotement). */
  const caps = {}; // id -> { demande, demandeA, url, le }
  function vraiePage(x) {
    const c = x.d.capture;
    if (!c || !c.chemin || !c.le || x.d.fin || ago(c.le) > 864e5 || (x.e.debut && new Date(c.le) < new Date(x.e.debut) - 5e3)) { delete caps[x.id]; return null; }
    const m = caps[x.id] || (caps[x.id] = {});
    const s = window.jobelloSupa && window.jobelloSupa();
    if (s && (m.demande !== c.le || Date.now() - m.demandeA > 100e3)) {
      m.demande = c.le; m.demandeA = Date.now();
      const rate = () => { if (m.demande === c.le && m.url) { m.url = ""; draw(); } };
      s.sb.storage.from("captures").createSignedUrl(c.chemin, 120).then(({ data, error }) => {
        if (error || !data) return rate();
        const img = new Image();
        img.onload = () => { if (m.le && c.le < m.le) return; m.url = data.signedUrl; m.le = c.le; draw(); };
        img.onerror = rate;
        img.src = data.signedUrl;
      }, rate);
    }
    return m.url ? m : null;
  }
  // le serveur n'a rien à montrer : page d'erreur ou blanche chez l'agent (capture.mjs)
  const siteVide = (x) => !!(x.d.capture && x.d.capture.vide && !x.d.fin && ago(x.d.capture.le) <= 864e5);
  const ilYA = (iso) => { const s = Math.max(0, Math.round(ago(iso) / 1000)); return s < 90 ? s + " s" : s < 5400 ? Math.round(s / 60) + " min" : Math.round(s / 3600) + " h"; };
  const legende = (iso) => (ago(iso) < 60e3 ? "Ce que voit ton agent, il y a " : "Dernière image de la page, il y a ") + ilYA(iso);
  /* Candidature par e-mail : l'agent écrit le mail dans Gmail (fenêtre « Gmail » au lieu du site carrière) */
  const isMail = (x, b) => /mail\.google/.test(b.site || "") || x.c.canal === "email" || /^e-mail/i.test(x.e.via || "");
  function gmailHTML(x, ag, etat, b) {
    const a = ag.postuleur, J = (x.d.journal || []).filter((j) => j.qui === "postuleur"), m = [...J].reverse().find((j) => j.mail)?.mail || {};
    const a_ = m.a || x.c.contact || "adresse de l'annonce", objet = m.objet || (x.dc ? "Re : dossier de compétences" : `Candidature au poste de ${x.c.poste || ""}`);
    const k = x.id + ":mail", texte = String(x.c.messageCandidature || ""), ok = etat === "ok", ecrit = ok || b.n >= 3;
    if (ecrit && texte) { cible[k] = { texte, type: "lettre", fini: ok || b.n >= 5 }; if (ok) shown[k] = texte.length; }
    const pj = ok || b.n >= 4 ? (x.e.fichiers || []).map((f) => `<span class="gm-pj">📎 ${E(f.nom || f.type)}</span>`).join("") : "";
    let body;
    if (etat === "ko") body = `<div class="bu-f"><div class="lock">L'agent s'est arrêté<em>Il a besoin de toi : ouvre la fiche</em></div></div>`;
    else if (!ecrit && etat !== "run") body = `<div class="vide">${x.prep ? "En préparation : le mail s'écrira ici" : x.file ? "En file : part au prochain « Exécuter »" : "Le mail s'écrira ici"}</div>`;
    else body = `<div class="gm"><div class="gm-h">Nouveau message</div><div class="gm-l"><span>À</span><b ${!ecrit ? "data-tg" : ""}>${E(a_)}</b></div><div class="gm-l"><span>Objet</span><b>${E(objet)}</b></div>${ecrit && texte ? `<div class="gm-b dv-paper-mini" data-k="${E(k)}"></div>` : `<div class="gm-b"><span class="dv-dots">${E(b.last.t || "Ouvre Gmail")}</span></div>`}<div class="gm-f">${pj}<span class="gm-send"${b.n >= 6 && !ok ? " data-tg" : ""}>${ok ? "Envoyé ✓" : "Envoyer"}</span></div>${ok ? `<div class="gm-ok">✓ Mail envoyé</div>` : ""}</div>`;
    const cur = etat === "run" ? curHTML(a, "E-mail") : "";
    return `<div class="bu-w bu-br bu-gm" data-br="${E(x.id)}" data-mail="1"><div class="bar"><i></i><i></i><i></i><span>✉️ Aperçu de l'agent · ${E(a_)}</span></div><div class="pg">${body}</div>${cur}</div>`;
  }
  function browserHTML(x, ag, etat) {
    const b = brState(x), anim = bro[x.id] || (bro[x.id] = { i: 0, c: 0 });
    if (isMail(x, b)) return gmailHTML(x, ag, etat, b);
    const vrai = etat === "run" || etat === "ko" ? vraiePage(x) : null;
    let body = "", cur = "";
    const prendre = prenable(x); // toucher la fenêtre : le vrai site s'ouvre (l'agent se met en pause)
    const a = ag[b.qui], lab = b.qui === "connexion" ? "Connexion" : "Remplissage";
    const vide = (etat === "run" || etat === "ko") && siteVide(x);
    if (vide) body = `<div class="vide hs" role="status">Le site de ${E(x.c.entreprise || "l'employeur")} ne s'affiche pas pour ton agent.${etat === "run" ? " Il réessaie…" : ""}</div>`;
    else if (vrai) body = `<img class="bu-cap" src="${E(vrai.url)}" alt="La page que ton agent remplit">`;
    else if (etat === "ok") body = `<div class="bu-f"><div class="ok">✓ ${x.dc ? "Dossier enregistré" : "Candidature envoyée"}</div></div>`;
    else if (etat === "stop") body = `<div class="bu-f"><div class="lock">${enPause(x) ? "Envoi en pause" : "Candidature annulée"}<em style="animation:none;color:#5b6470">${E((x.e.raison || "").replace(/[.\s]+$/, ""))}</em></div></div>`;
    else if (etat === "ko") body = `<div class="bu-f"><div class="lock">L'agent s'est arrêté<em>Il a besoin de toi : ${prendre ? "prends la main" : "ouvre la fiche"}</em></div></div>`;
    else if (etat !== "run") body = `<div class="vide">${x.prep ? "En préparation : rien ne part avant que le dossier soit prêt" : x.file ? "En file : part au prochain « Exécuter »" : "En attente"}</div>`;
    else if (b.attente) body = `<div class="vide">Connecte-toi à ${E(b.attente.site || b.site)} sur ton ordinateur : ton agent continue ensuite.</div>`;
    else if (!b.n && !b.last.qui) body = `<div class="vide">Le site va s'afficher ici</div>`;
    /* 30/12/2026 (Tullio : « la fenêtre qu'il affiche, ce n'est pas ce qu'il met dans la réalité ») : plus jamais de faux formulaire
       dessiné. La vraie page, ou une phrase qui dit où l'agent travaille et ce qu'il fait. */
    else {
      const ici = !!window.jobelloTelephone?.enCours?.(), fait = b.last.t && !tel() ? `<br><b style="font-weight:700">${E(court(b.last.t))}</b>` : "";
      body = `<div class="vide hs" role="status"><span>${x.e.par === "chrome" ? (ici ? "Ton agent remplit le site sur ce téléphone." : "Ton agent travaille dans ton Chrome, sur ton ordinateur : la page est ouverte là-bas.") : "Pas d'image de la page pour l'instant."}${fait}</span></div>`;
    }
    // la barre dit ce qu'on regarde : la vraie page (avec son âge), ou un dessin en attendant, sans fausse adresse
    const titre = vrai ? `<span data-cap-le="${E(vrai.le)}">${legende(vrai.le)}</span>` : "<span>Ton agent</span>";
    return `<div class="bu-w bu-br" data-br="${E(x.id)}"${prendre ? ` data-dv="prendre" data-id="${E(x.id)}"` : ""}><div class="bar"><i></i><i></i><i></i>${titre}</div><div class="pg">${body}</div>${cur}${prendre && etat !== "ko" && etat !== "stop" && !mainOf(x) ? `<button type="button" class="bu-prendre" data-dv="prendre" data-id="${E(x.id)}">Prendre la main</button>` : ""}</div>`;
  }
  function miniPaper(x, kind, ag, etat) {
    const k = x.id + ":" + kind, t = laneTexte(x, kind), J = jr(x, kind), a = ag[kind];
    if (t.texte) cible[k] = { texte: t.texte, type: kind === "cv" ? "cv" : "lettre", fini: t.fini };
    if (t.texte && t.fini) shown[k] = t.texte.length; // fini : affiché d'un coup, sans « réécrire » sous tes yeux
    const writing = t.texte && !(t.fini && (shown[k] ?? 0) >= t.texte.length);
    const run = writing || (!t.texte && etat === "run" && !x.file);
    const titre = kind === "lettre" ? (x.dc ? "Mail au recruteur" : "Lettre de motivation") : x.dc ? "Mis en avant" : "CV adapté";
    const inner = t.texte ? `<div class="pg${kind === "cv" ? " cv" : ""} dv-paper-mini" data-k="${E(k)}"></div>` : `<div class="vide">${run ? (J.length ? E(J[J.length - 1].t) : x.dc ? "Lit le mail du recruteur…" : "Lit l'annonce…") : x.prep ? "S'écrira pendant la préparation" : x.file ? "S'écrira ici" : "—"}</div>`;
    return `<div class="bu-w" data-mk="${E(k)}"><div class="bar"><i></i><i></i><i></i><span>${titre}${t.fini && !writing ? " ✓" : ""}</span></div>${inner}${run || writing ? curHTML(a, kind === "cv" ? "CV" : x.dc ? "Mail" : "Lettre") : ""}</div>`;
  }
  const fetes = new Set(JSON.parse(sessionStorage.getItem("bu-fetes") || "[]"));
  function bureauHTML(L, tous) {
    const run = L.filter((i) => etatOf(i) === "run"), ok = (tous || L).filter((i) => etatOf(i) === "ok");
    const nAg = run.reduce((m, x) => { const b = brState(x); return m + (x.c.lettre && !docOf(x.c.lettre) ? 1 : 0) + (x.c.cvAdapte && !docOf(x.c.cvAdapte) ? 1 : 0) + 1 + (b.attente ? 0 : 0); }, 0);
    const durees = ok.map((x) => x.e.debut && x.e.fin ? new Date(x.e.fin) - new Date(x.e.debut) : 0).filter((d) => d > 0 && d < 3 * 3600e3);
    const moy = durees.length ? dureeTxt(durees.reduce((a, b) => a + b, 0) / durees.length) : "";
    const stats = `<div class="bu-stats"><span><b>${nAg}</b> agent${nAg > 1 ? "s" : ""} au travail</span><span><b>${ok.length}</b> envoyée${ok.length > 1 ? "s" : ""}</span>${moy ? `<span>≈ <b>${moy}</b> par candidature</span>` : ""}${L.some((x) => x.e.attente) ? `<span style="border-color:var(--t-follow);color:var(--t-follow)"><b>À toi :</b> connecte-toi sur ton ordi</span>` : ""}</div>`;
    const rows = L.map((x, i) => {
      const etat = etatOf(x), ag = agentsOf(x, i), t0 = x.e.debut, t1 = etat === "ok" || etat === "ko" ? x.e.fin : null;
      const tm = t0 ? `<span class="tm" data-t0="${E(t0)}" ${t1 ? `data-t1="${E(t1)}"` : ""}>${dureeTxt((t1 ? new Date(t1) : Date.now()) - new Date(t0))}</span>` : "";
      const st = { ok: x.dc ? "Dossier enregistré ✓" : "Envoyée ✓", run: x.dc ? "Remplit le dossier" : "En cours", ko: "À toi", wait: x.prep ? prepTexte(x) : x.file ? "En file" : "En attente", stop: enPause(x) ? "En pause" : "Annulée" }[etat];
      const conf = etat === "ok" && ago(x.e.fin) < 10 * 60e3 && !fetes.has(x.id) ? (fetes.add(x.id), sessionStorage.setItem("bu-fetes", JSON.stringify([...fetes])), `<div class="bu-confetti">${Array.from({ length: 28 }, (_, k) => `<i style="left:${(k * 37) % 100}%;background:${COUL[k % COUL.length]};animation-delay:${(k % 7) * 0.08}s"></i>`).join("")}</div>`) : "";
      return `<div class="bu-row ${etat}" data-dv="sel" data-id="${E(x.id)}"><div class="bu-rh"><b>${E(x.c.entreprise || "Offre")}</b><small>${E(x.c.poste || "")} · ${st}</small>${tm}</div>
        <div class="bu-win">${miniPaper(x, "lettre", ag, etat)}${miniPaper(x, "cv", ag, etat)}${browserHTML(x, ag, etat)}</div>${conf}</div>`;
    }).join("");
    return stats + `<div class="bu-wall">${rows}</div>`;
  }
  /* Animation : les curseurs suivent le texte qui s'écrit et les champs qui se remplissent */
  function placeCursors() {
    document.querySelectorAll("#dv-ov .bu-w").forEach((w) => {
      const cur = w.querySelector("[data-cur]"); if (!cur) return;
      const tg = w.querySelector(".dv-caret") || w.querySelector("[data-tg]"); if (!tg) return;
      const r = w.getBoundingClientRect(), q = tg.getBoundingClientRect();
      const x = Math.min(r.width - (cur.offsetWidth || 60) - 2, Math.max(4, q.left - r.left + Math.min(q.width, 30) - 2)), y = Math.min(r.height - 22, Math.max(22, q.top - r.top + q.height / 2));
      cur.style.left = x + "px"; cur.style.top = y + "px";
    });
    document.querySelectorAll("#dv-ov [data-cap-le]").forEach((el) => { const t = legende(el.dataset.capLe); if (el.textContent !== t) el.textContent = t; });
    document.querySelectorAll("#dv-ov .tm[data-t0]").forEach((el) => { if (!el.dataset.t1) el.textContent = dureeTxt(Date.now() - new Date(el.dataset.t0)); });
  }
  let brT = 0;
  function tickBrowser() {
    if (!open || (vue !== "bureau" && !tel())) return;
    if (++brT % 3) return;
    let redraw = false;
    items().forEach((x, idx) => {
      if (etatOf(x) !== "run" || x.e.attente || siteVide(x) || vraiePage(x)) return; const b = brState(x); if (b.n < 3 || !b.champs.length || isMail(x, b)) return;
      const a = bro[x.id] || (bro[x.id] = { i: 0, c: 0 }), ch = b.champs.slice(0, 7), v = String((ch[a.i] || [])[1] || "");
      if (a.i >= ch.length - 1 && a.c >= v.length) return;
      if (a.c < v.length) a.c += Math.max(1, Math.ceil(v.length / 14)); else { a.i++; a.c = 0; }
      const el = document.querySelector(`#dv-ov [data-br="${CSS.escape(x.id)}"] .pg`);
      if (el) { const ag = agentsOf(x, idx); const tmp = document.createElement("div"); tmp.innerHTML = browserHTML(x, ag, "run"); const n = tmp.querySelector(".pg"); if (n) el.innerHTML = n.innerHTML; } else if (!tel()) redraw = true; // téléphone : fenêtre du site absente (liste, autres onglets) → on fait seulement avancer l'animation
    });
    if (redraw) draw();
  }
  setInterval(() => { try { tickBrowser(); placeCursors(); } catch {} }, 60);


  /* ---------- iPhone : la liste, puis le détail ---------- */
  const tel = () => { try { return matchMedia("(max-width:700px)").matches; } catch { return false; } };
  let onglet = "form", ongletChoisi = false;
  // sans choix de Tullio, on montre ce qui bouge : la lettre ou le CV qui s'écrit, sinon le site
  const ongletAuto = (x) => { if (etatOf(x) !== "run" || brState(x).n) return "form"; const l = laneTexte(x, "lettre"), c = laneTexte(x, "cv"); return l.texte && !l.fini ? "lettre" : c.texte && !c.fini ? "cv" : "form"; };
  // « Prends la main » (Coach+) : la page est gardée ouverte sur le serveur, la personne peut faire l'étape depuis son téléphone
  const mainOf = (x) => { const m = x && x.d && x.d.main; return m && m.id && m.serveur && new Date(m.jusqua) > new Date() ? m : null; };
  const besoin = (x) => etatOf(x) === "ko" || !!mainOf(x) || (etatOf(x) === "run" && !!x.e.attente);
  const nbEtapes = (x) => (x.dc ? ETAPES_DC : ETAPES).length;
  // rien encore de l'agent Candidature (hors serveur) : la lettre et le CV se préparent
  const enPrepa = (x) => x.e.agent !== "coachplus" && !brState(x).n && !brState(x).last.qui;
  // étape en cours (1 à N) d'après le journal de l'agent ; N si envoyée ; 0 si pas commencée ; 1 dès que l'agent tourne
  const avance = (x) => { const et = etatOf(x), N = nbEtapes(x); if (et === "ok") return N; return Math.min(N, brState(x).n || (et === "run" && !enPrepa(x) ? 1 : 0)); };
  const dernier = (x) => { const t0 = x.e.statut === "en_cours" && x.e.debut ? new Date(x.e.debut).getTime() - 5e3 : 0; const J = (x.d.journal || []).filter((j) => !t0 || new Date(j.le).getTime() >= t0); return J[J.length - 1]; };
  const court = (t) => String(t || "").replace(/[.\s]+$/, "");
  function raisonOf(x) {
    const m = mainOf(x); if (m) return court(m.raison || "Il faut une action de ta part sur le site") + ".";
    if (auNavigateur(x)) return (window.jobelloTexteNavigateur?.() || court(x.e.raison)) + ".";
    if (x.e.attente && x.e.agent === "coachplus") return `Connecte-toi sur ${x.e.attente.site || brState(x).site}, ou crée ton compte si tu n'en as pas.`;
    if (x.e.attente) return `Connecte-toi sur ${x.e.attente.site || brState(x).site} dans Chrome sur ton ordinateur : l'agent continue tout seul ensuite.`;
    if (fige(x) && x.e.statut === "en_cours" && window.jobelloPasSur?.(x.e)) return "L'agent s'est arrêté au moment d'envoyer. Elle est peut-être déjà partie : regarde tes mails avant de la refaire.";
    if (fige(x) && x.e.statut === "en_cours") return "L'agent ne donne plus de nouvelles depuis un moment. Ouvre la fiche pour relancer ou finir toi-même.";
    return court(x.e.raison || "L'agent n'a pas pu terminer") + ".";
  }
  const QUOI = { connexion: "te connecter ou créer ton compte", compte: "te connecter ou créer ton compte", valider: "créer ton compte ou te connecter", captcha: "prouver que tu n'es pas un robot", question: "répondre à une question", case: "cocher une case", site: "une étape sur le site" };
  /* 26/12/2026 (Tullio) : agent bloqué sans page gardée sur le serveur (ex. France Travail en erreur) : toucher la carte ouvre
     la page dans l'appli, la personne fait l'étape, puis « J'ai envoyé moi-même » ou « Relancer l'agent ». */
  const pageIci = (x) => [x.e.reprise, x.e.parToi && x.e.page, x.c.lienPostuler, x.c.lien].find((u) => /^https?:\/\//i.test(u || "") && !pageConfirmation(u)) || "";
  /* 26/12/2026 (Sodern) : l'adresse est-elle une page « candidature envoyée » ? Même règle que agents-serveur/src/preuve.mjs.
     Chaque morceau du chemin (et des paramètres) doit dire cela à lui seul : « postulatesuccess », « applysuccess », « merci »,
     « thank-you-for-applying » oui ; « customer-success », « responsable-success-client », « success-story » non. */
  const MOT = "apply|applying|applied|application|postulate|postuler|postulation|candidature|submit|submission|envoi|form|page";
  const FIN = "merci|confirmation|confirmed|success|successful|thank[-_]?you|thanks|candidature[-_]?envoyee|application[-_]?(?:sent|submitted)";
  const CONFIRMEE = new RegExp(`^(?:(?:${MOT})[-_]?)*(?:${FIN})(?:[-_]?(?:${MOT}|for|pour|your|votre|ta|de|the))*$`);
  const pageConfirmation = (u) => {
    let x; try { x = new URL(u); } catch { return false; }
    if (!/^https?:$/.test(x.protocol)) return false;
    let s = x.pathname + x.search + x.hash; try { s = decodeURIComponent(s); } catch {}
    s = s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (/already[-_+ ]?(applied|submitted)|deja[-_+ ]?postule|success=(false|0)/.test(s)) return false; // « déjà postulé » n'est pas un envoi
    return s.split(/[\/?&=#]+/).some((m) => CONFIRMEE.test(m.replace(/\.[a-z]{2,5}$/, "")));
  };
  window.jobelloPageConfirmation = pageConfirmation;
  /* La page de confirmation atteinte par la personne, retenue par candidature (mémoire du téléphone + envoi.confirmeePage).
     Une adresse de reprise posée par la personne est aussi dans lienPostuler : celle où l'agent s'est arrêté seul n'y est pas. */
  const CLE = "jb-confirmees";
  const lues = () => { try { return JSON.parse(localStorage.getItem(CLE) || "{}") || {}; } catch { return {}; } };
  const retenir = (id, url) => { const m = lues(); if (url) m[id] = url; else delete m[id]; try { localStorage.setItem(CLE, JSON.stringify(m)); } catch {} };
  const confirmee = (c) => { const e = (c && c.envoi) || {}; return (c && lues()[c.id]) || e.confirmeePage || (e.reprise && e.reprise === c.lienPostuler && pageConfirmation(e.reprise) ? e.reprise : ""); };
  window.jobelloConfirmee = confirmee;
  window.jobelloRetenirConfirmee = retenir;
  const partie = (x) => !x.dc && !x.file && x.c.statut === "a_envoyer" && !!confirmee({ ...x.c, id: x.id, envoi: x.e });
  const pasSur = (x) => !!window.jobelloPasSur?.(x.e);
  const aFaireIci = (x) => !pasSur(x) && !x.dc && !x.file && !mainOf(x) && x.e.statut === "bloquee" && x.c.statut === "a_envoyer" && !["mail", "inscription"].includes(x.e.action) && !/question/i.test(x.e.raison || "") && !!pageIci(x);
  const doublon = (x) => /déjà une candidature envoyée|déjà postulé à cette offre/i.test(x.e.raison || "");
  /* 26/12/2026 (Tullio) : « Prendre la main sur le site » : la page où en est l'agent (direct/<id>.url), sinon celle gardée
     sur la fiche, sinon l'annonce. Jamais un site qui refuse les robots (PAS_ICI). */
  const permise = (u) => { if (!/^https?:\/\//i.test(u || "")) return false; try { return !PAS_ICI.test(new URL(u).hostname.replace(/\.+$/, "")); } catch { return false; } };
  const urlSite = (x) => [x.d.url, x.e.page, x.c.lienPostuler, x.c.lien].find((u) => permise(u) && !pageConfirmation(u)) || "";
  // seulement les envois de l'agent Coach+ (serveur) : la pause l'arrête avant son prochain clic, rien ne part deux fois
  // jamais quand son propre Claude s'en occupe (notre serveur partirait en double), ni sur une mauvaise offre (« Réessayer » ou « C'est la bonne offre », sur la fiche)
  const monClaude = (x) => x.e.action === "claude" || x.e.par === "claude";
  const proche = (x) => !!window.jobelloEstProche?.(x.e), autreOffre = (x) => x.e.statut === "bloquee" && (!!x.e.offreRefusee || proche(x));
  const prenable = (x) => !monClaude(x) && !autreOffre(x) && !pasSur(x) && !x.file && !x.prep && !x.dc && x.e.agent === "coachplus" && x.c.statut === "a_envoyer" && ["en_cours", "valide", "a_valider", "bloquee", "pause"].includes(x.e.statut)
    && x.e.action !== "mail" && x.c.canal !== "email" && !exclueX(x) && (!!mainOf(x) || !!urlSite(x));
  // l'adresse atteinte dans la vue intégrée remplit le champ toute seule (sauf si la personne y a écrit elle-même)
  let tape = false;
  // pages qu'on ne garde pas : sites qui refusent les robots (même liste que postuler.js) et pages de connexion
  const PAS_ICI = /(^|\.)(indeed|glassdoor|monster|linkedin)\.((com|co)(\.[a-z]{2})?|[a-z]{2})$|(^|\.)(hellowork|meteojob|jobteaser|welcometothejungle)\.(com|fr)$|(^|\.)(apec|cadremploi)\.fr$|(^|\.)lnkd\.in$/i;
  const notee = (u, id, depart) => {
    // page de confirmation atteinte par la personne (pas celle qu'on vient d'ouvrir) : retenue, jamais adresse de reprise
    if (pageConfirmation(u)) {
      if (id && u !== depart) { retenir(id, u); window.jobelloNoterConfirmation?.(id, u); draw(); }
      return;
    }
    if (tape) return;
    try { const x = new URL(u); if (PAS_ICI.test(x.hostname.replace(/\.+$/, "")) || /(connexion|login|signin|sign-in|auth|oauth|compte\/creer)/i.test(x.pathname) || /already[-_]?(applied|submitted)|deja[-_]?postule/i.test(u)) return; } catch { return; }
    collee = u; const i = document.getElementById("ts-adr"); if (i) i.value = u;
  };
  /* 30/12/2026 (Tullio : « il y a trop d'options ») : la page de l'agent s'ouvre dans UNE fenêtre (la-main.js), avec les deux choix.
     Le site ouvert sur le téléphone ne reste que pour les sites qui refusent notre serveur ou les robots. */
  const enFenetre = (x) => prenable(x) && !!window.jobelloFenetreMain && !attendChrome(x)
    && (!!mainOf(x) || !refus(x) && (x.e.statut !== "bloquee" || !sansRobot(x) && !(/question/i.test(x.e.raison || "") && x.e.action !== "site")) && !partie(x) && !doublon(x));
  const surTelephone = (id) => { ouvrirFeuille(id, "demande"); const b = document.querySelector('#ts-fond [data-dv="prendre-ok"]'); if (b) prendreLaMain(id, b); };
  // lus par la fenêtre, d'où qu'elle soit ouverte (bandeau, fiche même ancienne, « Mes agents »)
  const xDe = (id) => { const c = state.cands.find((y) => y.id === id); return items().find((i) => i.id === id && !i.dc) || (c && c.envoi ? { id, c, e: c.envoi, d: directs[id] || {} } : null); };
  window.jobelloMainInfos = (id) => { const x = xDe(id); if (!x) return null; return {
    entreprise: x.c.entreprise, poste: x.c.poste, main: mainOf(x), action: ["bloquee", "pause"].includes(x.e.statut) ? x.e.action : "", lent: !!window.jobelloCoachPlusMiroir?.(), surTelephone: urlSite(x) && items().some((i) => i.id === id) ? () => surTelephone(id) : null,
    prepare: !mainOf(x) && x.e.statut === "bloquee" && ["inscription", "compte", "valider"].includes(x.e.action),
    etape: () => { const y = xDe(id), j = y && dernier(y); return j ? court(j.t || j.texte || "") : ""; } }; };
  window.jobelloEnFenetre = (id) => { const x = xDe(id); return !!x && enFenetre(x); };
  // page ouverte sur le téléphone : au retour dans l'appli, une seule question (« Fermer » ne faisait rien)
  let revenu = false;
  const auRetour = (id) => { const x = items().find((i) => i.id === id); if (!x || !(besoin(x) || x.e.statut === "pause")) return; const p = priseEtat; if (feuilleId !== id) ouvrirFeuille(id, x.e.statut === "pause" ? "faite" : ""); else priseEtat = p; revenu = true; draw(); };
  const ouvrirPage = (url, id) => {
    if (window.jobelloOuvrirPage) return window.jobelloOuvrirPage(url, (u) => notee(u, id, url), () => auRetour(id));
    const voir = () => { if (document.hidden) return; document.removeEventListener("visibilitychange", voir); auRetour(id); };
    document.addEventListener("visibilitychange", voir); window.open(url, "_blank", "noopener");
  };
  let collee = ""; // adresse collée, gardée si la fenêtre se redessine
  function stopHTML(x, nom) {
    if (x.file) return `<div class="tl-stop"><div class="t">Arrêté : il a besoin de toi</div><p>${E(raisonOf(x))}</p></div>`;
    const m = mainOf(x);
    if (autreOffre(x)) return `<div class="tl-stop" data-dv="fiche" data-id="${E(x.id)}" role="button" tabindex="0"><div class="t">${proche(x) ? "Même poste, même entreprise" : "Ce n'est pas la bonne offre"}</div><p>${nom ? `<b>${E(x.c.entreprise || "Offre")}</b> : ` : ""}${E(raisonOf(x))}</p><button type="button" data-dv="fiche" data-id="${E(x.id)}">Choisir quoi faire</button></div>`;
    // toute la carte s'ouvre en grand (fenêtre « À toi ») ; le bouton fait la même chose
    return `<div class="tl-stop" data-dv="atoi" data-id="${E(x.id)}" role="button" tabindex="0"><div class="t">${m ? "À toi de jouer" : "Arrêté : il a besoin de toi"}</div><p>${nom ? `<b>${E(x.c.entreprise || "Offre")}</b> : ` : ""}${E(raisonOf(x))}</p>${m ? `<span class="tap">La page t'attend jusqu'à ${hm(m.jusqua)}</span>` : ""}<button type="button" data-dv="atoi" data-id="${E(x.id)}">${enFenetre(x) ? "Prendre la main" : aFaireIci(x) && !doublon(x) && !partie(x) ? "Faire l'étape moi-même" : "Voir quoi faire"}</button></div>`;
  }
  /* 30/12/2026 (Tullio : « ouvrir la fiche, c'est pas ça qu'il fallait faire ») : en pause, le détail n'avait que « Ouvrir la fiche ».
     Un seul gros bouton : la fenêtre avec les deux choix. */
  const attendCompte = (x) => ["inscription", "compte", "connexion"].includes(x.e.action);
  function pauseHTML(x) {
    if (x.file || !enPause(x)) return "";
    // entreprise que la personne avait exclue, puis remise : le même choix que sur la fiche
    if (x.e.exclue && !exclueX(x)) return `<div class="tl-stop" data-dv="fiche" data-id="${E(x.id)}" role="button" tabindex="0"><div class="t">En pause</div><p>Tu avais exclu cette entreprise. Rien ne part sans toi.</p><button type="button" data-dv="fiche" data-id="${E(x.id)}">Choisir quoi faire</button></div>`;
    if (!enFenetre(x)) return "";
    return `<div class="tl-stop" data-dv="atoi" data-id="${E(x.id)}" role="button" tabindex="0"><div class="t">${attendCompte(x) ? "À toi : connecte-toi" : "En pause"}</div><p>${attendCompte(x) ? "Le site demande un compte. Tu te connectes ici (ou tu crées ton compte), puis ton agent termine." : "Rien ne part. Ouvre la page du site pour débloquer ton agent, ou finis toi-même."}</p><button type="button" data-dv="atoi" data-id="${E(x.id)}">Prendre la main</button></div>`;
  }
  // lien du site où finir soi-même (quand l'agent n'a pas de page gardée sur le serveur)
  const siteOf = (x) => { const u = x.e.page || x.c.lienPostuler || x.e.lienOffre || x.c.lien || ""; return /^https?:\/\//i.test(u) ? u : ""; };
  // le site refuse les robots : relancer l'agent ne servirait à rien, c'est la personne qui envoie
  const sansRobot = (x) => { if (x.e.parToi || /(interdit|refuse|n.accepte pas) les robots/i.test(x.e.raison || "")) return true; try { return PAS_ICI.test(new URL(pageIci(x) || siteOf(x)).hostname.replace(/\.+$/, "")); } catch { return false; } };
  // CV et lettre prêts : le même PDF que « Télécharger le PDF » de la fiche (à défaut, les fichiers préparés pour l'envoi)
  function pdfHTML(x) {
    if (x.dc) return "";
    const L = [["CV", docOf(x.c.cvAdapte) || docOf(x.c.cv)], ["Lettre", docOf(x.c.lettre)]].filter(([, d]) => d)
      .map(([n, d]) => `<button type="button" class="ts-2" data-dv="pdf" data-doc="${E(d.id)}">⬇ ${n} (PDF)</button>`);
    if (!L.length) (x.e.fichiers || []).filter((f) => /^https?:\/\//i.test(f.url || "")).forEach((f) => L.push(`<a class="ts-2" href="${E(f.url + (f.url.includes("?") ? "&" : "?") + "download=" + encodeURIComponent(f.nom || f.type + ".pdf"))}" target="_blank" rel="noopener">⬇ ${f.type === "cv" ? "CV" : "Lettre"} (PDF)</a>`));
    return L.length ? `<div class="ts-pdf">${L.join("")}</div>` : "";
  }
  function feuilleHTML(x) {
    const m = mainOf(x), q = /question/i.test(x.e.raison || ""), site = siteOf(x), nomSite = (() => { try { return new URL(site).hostname.replace(/^www\./, ""); } catch { return "le site"; } })();
    let quoi, boutons;
    const prise = priseEtat && x.id === feuilleId ? priseEtat : ""; // "demande" (avant la pause) puis "faite"
    if (prise === "demande" && refus(x)) {
      return `<div class="ts-poignee"></div><h3>Ce site bloque ton agent</h3><p class="ts-poste">${E([x.c.entreprise || "Offre", x.c.poste].filter(Boolean).join(" · "))}</p>
        <div class="ts-quoi">Il refuse notre serveur, mais pas toi : finis ta candidature directement sur le site.${attendChrome(x) && !window.jobelloTelephone ? `<small>Ou laisse ton ordinateur allumé avec Chrome ouvert : ton agent la fera depuis là.</small>` : ""}</div>
        <button type="button" class="ts-go" data-dv="prendre-ok" data-id="${E(x.id)}">Je finis tout moi-même</button>${pdfHTML(x)}<button type="button" class="ts-non" data-dv="feuille-x">Plus tard</button>`;
    }
    if (prise === "demande") {
      return `<div class="ts-poignee"></div><h3>Prendre la main sur le site ?</h3><p class="ts-poste">${E([x.c.entreprise || "Offre", x.c.poste].filter(Boolean).join(" · "))}</p>
        <div class="ts-quoi">L'agent se met en pause. Tu ouvres le vrai site, tu fais ce que tu veux, puis tu relances l'agent.</div>
        <button type="button" class="ts-go" data-dv="prendre-ok" data-id="${E(x.id)}">Mettre en pause et ouvrir le site</button><button type="button" class="ts-non" data-dv="feuille-x">Annuler</button>`;
    }
    if (revenu && !partie(x)) {
      const seul = refus(x) || sansRobot(x) && !(x.e.parToi && collee);
      return `<div class="ts-poignee"></div><h3>Tu as envoyé ta candidature ?</h3><p class="ts-poste">${E([x.c.entreprise || "Offre", x.c.poste].filter(Boolean).join(" · "))}</p>
        <button type="button" class="ts-go" data-dv="envoye" data-id="${E(x.id)}">Oui, je l'ai envoyée</button><button type="button" class="ts-2" data-dv="page" data-id="${E(x.id)}">Non, j'y retourne</button>`
        + (seul || doublon(x) ? "" : `<button type="button" class="ts-2" data-dv="relancer" data-id="${E(x.id)}">Non, l'agent termine</button>`)
        + `<button type="button" class="ts-non" data-dv="feuille-x">Plus tard${x.e.statut === "pause" ? " (l'agent reste en pause)" : ""}</button>`;
    }
    if (m && !prise) {
      quoi = `${E(raisonOf(x))}<small>Ton agent a gardé la page ouverte jusqu'à ${hm(m.jusqua)}. Ton mot de passe n'est ni gardé, ni lu par l'agent.</small>`;
      boutons = `<button type="button" class="ts-go" data-dv="main" data-id="${E(x.id)}">Prendre la main</button>`
        + (q ? `<button type="button" class="ts-2" data-dv="fiche" data-id="${E(x.id)}">Répondre aux questions dans la fiche</button>` : "");
    } else if (pasSur(x)) {
      quoi = `${E(raisonOf(x))}<small>Regarde tes mails (et les indésirables) pour voir si l'employeur a bien reçu ta candidature. Ne la refais pas avant.</small>${window.jobelloReponsesHTML(x.e)}`;
      boutons = (x.e.statut === "bloquee" ? `<button type="button" class="ts-2" data-dv="envoye" data-id="${E(x.id)}">J'ai envoyé moi-même</button>` : "") + `<button type="button" class="ts-2" data-dv="fiche" data-id="${E(x.id)}">Ouvrir la fiche</button>`;
    } else if (partie(x) && (prise || x.e.statut === "bloquee")) {
      quoi = `On dirait que ta candidature est partie (page de confirmation).<small>Vérifie le mail de confirmation, puis touche « J'ai envoyé moi-même ».</small>`;
      boutons = `<button type="button" class="ts-go" data-dv="envoye" data-id="${E(x.id)}">J'ai envoyé moi-même</button>`
        + (pageIci(x) ? `<button type="button" class="ts-2" data-dv="page" data-id="${E(x.id)}">Ouvrir la page</button>` : "")
        + (sansRobot(x) ? "" : `<button type="button" class="ts-2" data-dv="relancer" data-id="${E(x.id)}">Relancer l'agent</button>`)
        + `<button type="button" class="ts-2" data-dv="fiche" data-id="${E(x.id)}">Ouvrir la fiche</button>`;
    } else if (prise || aFaireIci(x)) {
      const toi = !!x.e.parToi && !refus(x), seul = !toi && (sansRobot(x) || refus(x)); // « À envoyer par toi » : l'agent peut repartir de la page de l'employeur
      quoi = prise ? `Ton agent s'arrête à sa prochaine étape.<small>Ferme le site quand tu as fini, puis choisis ici. Si tu as déjà envoyé ta candidature, ne relance pas l'agent.</small>`
        : `${E(toi && window.jobelloRaisonToi?.(x.e.raison) || raisonOf(x))}<small>${toi ? "Si tu trouves la page de l'offre chez l'employeur, donne-la à ton agent : il fait le reste. Sinon, il cherche encore une fois." : seul ? "La page s'ouvre dans l'appli. Postule toi-même avec ton CV et ta lettre (boutons ci-dessous), ferme la page, puis touche « J'ai envoyé moi-même »." : "La page s'ouvre dans l'appli. Fais l'étape toi-même (par exemple « Postuler »), ferme la page, puis choisis ici."}</small>`;
      if (!prise) quoi += window.jobelloReponsesHTML?.(x.e) || "";
      boutons = `<button type="button" class="ts-go" data-dv="page" data-id="${E(x.id)}">${prise ? "Rouvrir le site" : refus(x) ? "Je finis tout moi-même" : "Ouvrir la page"}</button>` + pdfHTML(x)
        + `<button type="button" class="ts-2" data-dv="envoye" data-id="${E(x.id)}">J'ai envoyé moi-même</button>`
        + (!prise && doublon(x) || seul ? "" : `<label class="ts-lbl" for="ts-adr">${toi ? "Page de l'offre chez l'employeur (facultatif)" : "Page où tu t'es arrêté (remplie toute seule, ou à coller)"}</label><input class="ts-adr" id="ts-adr" type="url" inputmode="url" autocapitalize="off" autocorrect="off" placeholder="https://…">`
          + (toi ? "" : `<p class="ts-aide">L'agent ne voit pas la page ouverte sur ton téléphone. Il repart de l'adresse collée, dans son propre navigateur (vide : de la page où il s'était arrêté).</p>`)
          + `<button type="button" class="ts-2" data-dv="relancer" data-id="${E(x.id)}">Relancer l'agent</button>`)
        + `<button type="button" class="ts-2" data-dv="fiche" data-id="${E(x.id)}">Ouvrir la fiche</button>`;
    } else if (x.e.attente) {
      quoi = `${E(raisonOf(x))}<small>C'est ton ordinateur qui postule : la connexion doit se faire dans son Chrome.</small>`;
      boutons = (site ? `<a class="ts-go" href="${E(site)}" target="_blank" rel="noopener">Ouvrir ${E(nomSite)}</a>` : "") + `<button type="button" class="ts-2" data-dv="fiche" data-id="${E(x.id)}">Ouvrir la fiche</button>`;
    } else {
      quoi = `${E(raisonOf(x))}<small>${q ? "Les réponses se donnent dans la fiche de la candidature." : "Tu peux finir toi-même sur le site, puis noter dans la fiche que c'est envoyé."}</small>`;
      boutons = (q ? `<button type="button" class="ts-go" data-dv="fiche" data-id="${E(x.id)}">Répondre aux questions</button>` : site ? `<a class="ts-go" href="${E(site)}" target="_blank" rel="noopener">Finir moi-même sur ${E(nomSite)}</a>` : "")
        + (q ? "" : pdfHTML(x))
        + (q ? "" : `<button type="button" class="${site ? "ts-2" : "ts-go"}" data-dv="fiche" data-id="${E(x.id)}">Ouvrir la fiche</button>`);
    }
    return `<div class="ts-poignee"></div><span class="ts-tag">${prise ? "EN PAUSE" : "À TOI"}</span>
      <h3>${E(x.c.entreprise || "Offre")}</h3><p class="ts-poste">${E([x.c.poste, x.e.via].filter(Boolean).join(" · "))}</p>
      <div class="ts-quoi">${quoi}</div>${boutons}<button type="button" class="ts-non" data-dv="feuille-x">${prise ? "Plus tard (l'agent reste en pause)" : "Plus tard"}</button>`;
  }
  let feuilleId = null, priseEtat = "", feuilleLe = 0;
  function ouvrirFeuille(id, prise) {
    const x = items().find((i) => i.id === id); if (!x) return;
    fermerFeuille(); revenu = false; feuilleId = id; priseEtat = prise || ""; collee = ""; tape = false;
    const f = document.createElement("div"); f.id = "ts-fond"; f.className = "ts-fond"; feuilleLe = Date.now();
    const h0 = feuilleHTML(x); f.innerHTML = `<div class="ts-feuille" role="dialog" aria-modal="true" aria-label="Ton agent a besoin de toi"></div>`; f.firstElementChild.innerHTML = h0; f.firstElementChild.dataset.h = h0;
    f.addEventListener("click", (e) => { if (e.target === f) fermerFeuille(); });
    f.addEventListener("input", (e) => { if (e.target.id === "ts-adr") { collee = e.target.value; tape = true; } });
    // glisser vers le bas pour fermer, comme une feuille iPhone
    let y0 = null; const fe = f.firstElementChild;
    fe.addEventListener("touchstart", (e) => { if (fe.scrollTop <= 0) y0 = e.touches[0].clientY; }, { passive: true });
    fe.addEventListener("touchmove", (e) => { if (y0 === null) return; const dy = e.touches[0].clientY - y0; if (dy > 0) fe.style.transform = `translateY(${dy}px)`; }, { passive: true });
    fe.addEventListener("touchend", (e) => { if (y0 === null) return; const dy = (e.changedTouches[0] || {}).clientY - y0; y0 = null; if (dy > 90) fermerFeuille(); else fe.style.transform = ""; });
    document.body.appendChild(f);
    setTimeout(() => f.querySelector(".ts-go,.ts-2")?.focus({ preventScroll: true }), 280);
  }
  // l'écran se met à jour (page rendue, temps écoulé, agent reparti) : la fenêtre suit, ou se ferme si plus rien n'attend
  function majFeuille(L) {
    const f = document.getElementById("ts-fond"); if (!f || !feuilleId) return;
    const x = L.find((i) => i.id === feuilleId);
    if (!x || !(priseEtat ? prenable(x) : besoin(x))) return fermerFeuille();
    const h = feuilleHTML(x), fe = f.firstElementChild;
    if (fe && fe.dataset.h !== h) { fe.innerHTML = h; fe.dataset.h = h; const i = fe.querySelector("#ts-adr"); if (i) i.value = collee; }
  }
  function fermerFeuille() { feuilleId = null; priseEtat = ""; document.getElementById("ts-fond")?.remove(); }
  /* La pause d'abord (même « Annuler l'envoi » que la fiche), relue dans la base ; le site ne s'ouvre qu'ensuite. */
  async function prendreLaMain(id, bouton) {
    const x = items().find((i) => i.id === id);
    if (!x || !prenable(x) || bouton.disabled) return fermerFeuille();
    if (!window.jobelloPauseSite) { try { toast("Mets l'appli à jour, puis réessaie."); } catch {} return; }
    const url = urlSite(x); if (!url) return;
    bouton.disabled = true;
    // navigateur web : l'onglet s'ouvre pendant le toucher (après l'attente, il serait bloqué)
    const onglet = window.jobelloOuvrirPage ? null : window.open("", "_blank");
    if (onglet) onglet.opener = null;
    let ok = false; try { ok = await window.jobelloPauseSite(id); } catch {}
    if (!ok || feuilleId !== id) { onglet?.close(); bouton.disabled = false; if (!ok && feuilleId === id) fermerFeuille(); draw(); return; }
    priseEtat = "faite"; notee(url, id, url); draw();
    if (onglet) { onglet.location.href = url; const voir = () => { if (document.hidden) return; document.removeEventListener("visibilitychange", voir); auRetour(id); }; document.addEventListener("visibilitychange", voir); }
    else if (window.jobelloOuvrirPage) ouvrirPage(url, id);
    else { try { toast("Ton navigateur a bloqué la fenêtre : autorise les fenêtres, ou touche « Rouvrir le site »."); } catch {} }
  }
  // coupe au mot, avec « … »
  const couper = (t, n) => { t = court(t); if (t.length <= n) return t; const s = t.slice(0, n + 1), i = s.lastIndexOf(" "); return (i > n / 2 ? s.slice(0, i) : t.slice(0, n)).replace(/[\s,;:(]+$/, "") + "…"; };
  function arretLigne(x) {
    const r = String(x.e.raison || "");
    if (/(interdit|refuse|n.accepte pas) les robots/i.test(r)) return "ce site interdit les robots, à toi d'envoyer";
    const p = r.split(/[.;](?:\s|$)/)[0].replace(/^(Ce |Cet |Cette |La |Le |Les |L['’]|Il |Une |Un |Plus )/, (m) => m.toLowerCase());
    return couper(p, 70) || "il a besoin de toi";
  }
  function statutLigne(x) {
    const et = etatOf(x), b = brState(x), A = window.jobelloAgents || {};
    if (besoin(x)) { const m = mainOf(x); if (m) return "À toi : " + (QUOI[m.action] || "une étape à faire") + " (page ouverte)"; if (x.e.attente) return "À toi : connecte-toi sur ton ordinateur"; if (auNavigateur(x)) return "À toi : ce site refuse notre serveur"; const r = String(x.e.raison || ""), q = r.match(/(\d+|une|deux|trois) questions?/i); return q ? `Arrêté : ${q[0].replace(/^une /i, "1 ").replace(/^deux /i, "2 ").replace(/^trois /i, "3 ")} pour toi` : "Arrêté : " + arretLigne(x); }
    if (attendChrome(x)) return window.jobelloTexteNavigateur(x.e);
    if (et === "run") return court((dernier(x) || {}).t || b.last.t || x.e.etape || "Démarre");
    if (et === "ok") return (x.dc ? "Dossier enregistré" : "Envoyée") + quandParti(x.e.fin) + (x.e.via ? " via " + x.e.via : "");
    if (enPause(x)) return exclueX(x) ? "Exclue par toi" : attendCompte(x) && enFenetre(x) ? "En pause : connecte-toi pour continuer" : "En pause : rien ne part";
    if (et === "stop") return "Annulée" + (x.e.raison ? " : " + court(x.e.raison) : "");
    if (x.attente) return "En attente de ton accord pour Claude";
    if (x.prep && x.relire && !x.encours) return `Annonce pas encore lisible : nouvel essai vers ${hm(x.relire)}, tout seul. Rien n'est écrit avant.`;
    if (x.prep) return prepTexte(x);
    const q = A.quand ? A.quand(x.e) : "";
    return (x.file ? "En file" : x.e.statut === "a_valider" ? "Attend ton OK" : "Prête") + (q && x.e.statut !== "a_valider" ? " · part " + q : ""); // « attend ton OK » ne part pas « tout de suite »
  }
  /* 30/12/2026 (Tullio, Airbus) : la préparation (dans l'appli) se suit ici, étape par étape, comme l'envoi */
  const prepLive = (x) => { const u = x.file ? x.file.url : x.url; try { return u && live && live.url === u ? live : null; } catch { return null; } };
  function prepTexte(x) {
    const l = prepLive(x);
    if (x.attente) return "En attente de ton accord pour Claude";
    if (l && l.state === "run") return ((LIVE_STEPS.find(([k]) => k === l.cur) || [])[2] || "Je prépare ton dossier") + "…";
    if (l && l.state === "done") return "Dossier prêt : ton agent prend le relais";
    if (x.encours) return x.ailleurs || (x.file && x.file.ailleurs) ? "Ton dossier s'écrit sur ton autre appareil" : "L'agent ouvre l'offre…";
    if (l && l.state === "pause" && !x.relire) return "En pause : reprend dès que tu restes dans l'appli";
    return "En attente de la lecture du poste par l'agent";
  }
  window.jobelloPrepTexte = (x) => x.relire && !x.encours ? `Annonce pas encore lisible : nouvel essai vers ${hm(x.relire)}, tout seul` : prepTexte(x);
  /* 30/12/2026 (Tullio) : le site s'ouvre pendant que CV et lettre s'écrivent (live.site, index.html suivreSite) */
  function siteLi(l) {
    const s = l && l.site, ecrit = l && l.state === "run", fin = " Rien ne part avant que ton CV et ta lettre soient finis.";
    let cls = "wait", dt = "Ton agent s'en occupe ensuite. Tu le suis ici, sans changer d'écran.";
    if (s && s.etat === "fini" && s.arret?.raison && (ecrit || l.state === "done")) { cls = "stop"; dt = court(s.arret.raison) + "." + (ecrit ? " Ton CV et ta lettre s'écrivent quand même." : ""); }
    else if (ecrit && s?.etat === "travaille") { const t = court(s.lignes?.[s.lignes.length - 1]?.t); cls = "on"; dt = (t || "Ton agent ouvre le site") + "." + fin; }
    else if (ecrit && s?.etat === "attend") dt = "Le site est ouvert, ton agent a fait ce qu'il pouvait sans documents. Il attend ton CV et ta lettre : rien ne part avant qu'ils soient finis.";
    return `<li class="${cls}"><span class="ic" aria-hidden="true"></span><div><b>Postuler sur le site</b><div class="dt">${E(dt)}</div></div></li>`;
  }
  const prepCorps = (x) => `<p class="dv-pq" role="status">${E(x.relire && !x.encours ? statutLigne(x) : prepTexte(x))}</p><ol class="live-steps">${liveListe(prepLive(x))}${siteLi(prepLive(x))}</ol>`;
  const prepVue = (x) => { const l = prepLive(x); return `<div class="dv-prep" data-prep="${E(x.file.url)}">${prepCorps(x)}</div>${l && l.state === "run" ? `<button type="button" class="ghost small danger" data-live="stop" style="align-self:flex-start;margin-top:14px">Arrêter la préparation</button>` : ""}`; };
  const flotBas = () => document.querySelectorAll("#dv-ov .dv-prep .dt.stream").forEach((el) => (el.scrollTop = el.scrollHeight));
  // appelé à chaque avancée de la préparation (index.html) : l'écran entier à chaque étape, seulement le texte entre deux
  let prepCle = "", prepT = 0, prepSite;
  window.jobelloPrepMaj = () => {
    const l = typeof live !== "undefined" && live && live.direct ? live : null, cle = l ? [l.url, l.cur, l.state].join("|") : "";
    if (cle !== prepCle) {
      prepCle = cle;
      document.querySelectorAll("#ag-panel [data-dv=open][data-id]").forEach((r) => { const x = items().find((i) => i.id === r.dataset.id), s = r.querySelector(".ag-pr"), p = r.querySelector(".ag-ps"); if (!x || !s || !x.prep) return; s.textContent = window.jobelloPrepTexte({ ...x, url: x.file.url }); if (p) p.textContent = x.encours ? "Préparation" : "En file"; r.classList.toggle("run", !!x.encours); r.classList.toggle("wait", !x.encours); });
      drawBouton(); return draw();
    }
    if (!open || !l || (l.site === prepSite && Date.now() - prepT < 150)) return; // l'état du site, lui, ne se perd jamais
    const el = document.querySelector("#dv-ov .dv-prep"); if (!el || el.dataset.prep !== l.url) return;
    const x = items().find((i) => i.id === "g:" + l.url); if (!x) return;
    prepT = Date.now(); prepSite = l.site; el.innerHTML = prepCorps(x); flotBas();
  };
  function ring(x) {
    if (x.prep) { const l = prepLive(x), n = l ? (l.state === "done" ? LIVE_STEPS.length : Math.max(0, LIVE_STEPS.findIndex(([k]) => k === l.cur))) : 0; return `<span class="tl-ring" style="background:conic-gradient(var(--accent) ${Math.round((n / LIVE_STEPS.length) * 100)}%,var(--surface-2) 0)"><span aria-hidden="true" style="font-size:1rem">✍️</span></span>`; }
    const et = etatOf(x), N = nbEtapes(x), n = avance(x), c = besoin(x) ? "#f2a65a" : "var(--accent)";
    return `<span class="tl-ring" style="background:conic-gradient(${c} ${Math.round((n / N) * 100)}%,var(--surface-2) 0)"><span>${et === "ok" ? "✓" : n + "/" + N}</span></span>`;
  }
  function rowHTML(x) {
    const et = besoin(x) ? "ko" : etatOf(x);
    return `<button type="button" class="tl-row ${et}" data-dv="sel" data-id="${E(x.id)}">${ring(x)}<span class="tx"><b>${E(x.c.entreprise || "Offre")}</b><small>${E(x.c.poste || "")}</small><span class="st ${et}">${E(statutLigne(x))}</span></span><span class="ch">›</span></button>`;
  }
  // un dossier s'écrit, ou un envoi va partir tout seul : ce n'est pas une « pause »
  const enRoute = (L) => { const A = window.jobelloAgents || {}; return L.some((i) => i.encours || (!i.file && i.e.statut === "valide" && etatOf(i) === "wait" && /^tout de suite/.test((A.quand && A.quand(i.e)) || ""))); };
  function pillHTML(L) {
    const run = L.some((i) => etatOf(i) === "run" && !besoin(i)), toi = L.some(besoin);
    const fini = !run && !toi && L.length && !L.some(enPause) && L.every((i) => !i.file && ["ok", "stop"].includes(etatOf(i)));
    const [cls, lab] = run ? ["", "EN DIRECT"] : toi ? [" toi", "À TOI"] : fini ? [" off", "TERMINÉ"] : enRoute(L) ? ["", "EN COURS"] : L.some((i) => attendChrome(i) || i.prep) ? [" off", "EN ATTENTE"] : [" off", "PAUSE"];
    return `<span class="dv-live${cls}"><i></i>${lab}</span>`;
  }
  // 26/12/2026 : Claude pas accepté : les offres gardées attendent, avec le bouton pour accepter
  const accordHTML = (L) => L.some((i) => i.attente) ? `<div class="tl-stop"><div class="t">Rien n'est préparé</div><p>Tes offres sont gardées : Claude écrit ta lettre et ton CV dès que tu l'acceptes.</p><button type="button" data-dv="accord">Accepter Claude et préparer</button></div>` : "";
  // agent arrêté (accord retiré, pause, « Arrêter ») : « Mes agents » le dit, avec de quoi le relancer
  const arretHTML = () => window.jobelloCoachPlus && window.jobelloCoachPlus() && window.jobelloAgentArrete && window.jobelloAgentArrete() ? `<div class="tl-stop"><div class="t">Ton agent est arrêté</div><p>Aucune candidature ne part tant que tu ne le relances pas.</p><button type="button" data-dv="relancer-agent">Relancer mon agent</button></div>` : "";
  // « Arrêter mon agent » là où on regarde les envois partir : même action et même question que sur l'accueil
  // 30/12/2026 (Tullio, MBDA envoyée) : seulement quand un agent travaille ou va partir ; sinon il n'y a rien à arrêter
  const auTravail = (x) => !!x.file || ["en_cours", "valide", "a_valider"].includes(x.e.statut) && x.c.statut === "a_envoyer";
  window.jobelloAgentOccupe = () => items().some(auTravail);
  const arreterHTML = () => window.jobelloAgentOccupe() && window.jobelloCoachPlus?.() && window.jobelloArreterAgent && !window.jobelloAgentArrete?.() ? `<div><button type="button" class="ghost small danger" data-dv="arreter-agent" style="margin:0 0 10px">Arrêter mon agent</button></div>` : "";
  // aucun CV : des dossiers attendent et rien ne part : on le dit, avec le bouton
  const cvHTML = () => window.jobelloSansCv && window.jobelloSansCv() && (state.cands.some((c) => c.statut === "a_envoyer" && !(c.envoi && c.envoi.statut) && !c.cv && !c.cvAdapte && !c.sansEnvoi && c.decision !== "pause" && c.decision !== "stop") || (window.jobelloEnPreparation?.() || []).length) ? `<div class="tl-stop"><div class="t">Il manque ton CV</div><p>Ajoute-le, tes candidatures partiront.</p><button type="button" data-dv="cv">Ajouter mon CV</button></div>` : "";
  /* 26/12/2026 : l'ordinateur ne donne plus signe de vie depuis 10 minutes : la candidature qui l'attend (ou restée en
     plan depuis 15 minutes) peut être faite par ce téléphone, sur un toucher (telephone.js, appli seulement). */
  const ordiLa = () => { const p = state.profil || {}; return p.coachplusChrome === true && Date.now() - Date.parse(p.coachplusChromeVu || "") < 10 * 60e3; };
  const pourTelephone = (x) => !x.file && !x.dc && !x.prep && x.c.statut === "a_envoyer" && (auNavigateur(x) || (x.e.statut === "en_cours" && x.e.par === "chrome" && ago(x.e.debut) > 15 * 60e3));
  const telephoneHTML = (L) => {
    const T = window.jobelloTelephone;
    if (!T || T.enCours() || ordiLa() || window.jobelloAgentArrete?.() || !L.some(pourTelephone)) return "";
    return `<div class="tl-stop jb-ici"><div class="t">Attend ton ordinateur ou ton téléphone</div><p>Garde Jobolino ouvert pendant que ton agent remplit le formulaire.</p><button type="button" data-dv="sur-telephone">La faire maintenant sur ce téléphone</button></div>`;
  };
  function telListe(L, lancer) {
    const ko = L.filter(besoin), run = L.filter((i) => i.encours || etatOf(i) === "run" && !besoin(i)), att = L.filter((i) => etatOf(i) === "wait" && !i.encours), ok = L.filter((i) => etatOf(i) === "ok"), pz = L.filter(reprise), mc = L.filter(deCote), st = L.filter((i) => etatOf(i) === "stop" && !enPause(i));
    const sub = [run.length && `<b>${run.length}</b> au travail`, ko.length && `<b>${ko.length}</b> attend${ko.length > 1 ? "ent" : ""} ta réponse`, att.some((i) => i.attente) && `${att.filter((i) => i.attente).length} en attente de ton accord`, att.some((i) => i.prep && !i.attente) && `${att.filter((i) => i.prep && !i.attente).length} en préparation`, att.some((i) => !i.prep) && `${att.filter((i) => !i.prep).length} en attente`, ok.length && `${ok.length} envoyée${ok.length > 1 ? "s" : ""}`, pz.length && `${pz.length} en pause`, mc.length && `${mc.length} mis de côté`].filter(Boolean).join(" · ");
    const sec = (t, A) => A.length ? `<div class="tl-sec">${t}</div>${A.map(rowHTML).join("")}` : "";
    return `<div class="dv-top">${pillHTML(L)}<h2>Mes agents</h2><button type="button" class="ghost" data-dv="close">Fermer</button></div><div class="tl-sub">${sub}</div>
      <div class="tl-scroll">${arretHTML()}${arreterHTML()}${cvHTML()}${accordHTML(L)}${telephoneHTML(L)}${ko.map((x) => stopHTML(x, true)).join("")}${sec("En ce moment", run)}${sec("Ensuite", att)}${sec("Envoyées", ok)}${sec("En pause", pz)}${sec("Mis de côté", mc)}${sec("Annulées", st)}<div class="dv-foot">${lancer}</div></div>`;
  }
  function docVue(x, kind, etat) {
    const k = x.id + ":" + kind, t = laneTexte(x, kind);
    if (!t.texte) return `<div class="dv-empty" style="min-height:200px"><span>${etat === "run" ? `<span class="dv-dots">${kind === "lettre" ? "La lettre va s'écrire ici" : "Le CV va se construire ici"}</span>` : x.file ? "Elle s'écrira ici dès que les agents partent." : "Rien à écrire pour l'instant."}</span></div>`;
    if (t.fini) shown[k] = t.texte.length;
    cible[k] = { texte: t.texte, type: kind === "cv" ? "cv" : "lettre", fini: t.fini };
    return `<div class="dv-paper${kind === "cv" ? " cv" : ""}" data-k="${E(k)}"></div>`;
  }
  // sous l'image : ce que l'agent vient de faire, le plus récent en haut (« je le vois pas travailler »)
  function suitHTML(x, et) {
    const t0 = x.e.debut ? new Date(x.e.debut).getTime() - 5e3 : 0, J = et === "run" ? (x.d.journal || []).filter((j) => ["postuleur", "connexion"].includes(j.qui) && j.t && new Date(j.le).getTime() >= t0).slice(-4).reverse() : [];
    return J.length ? `<ul class="tl-suit">${J.map((j) => `<li><time>${hm(j.le)}</time><span>${E(j.t)}</span></li>`).join("")}</ul>` : "";
  }
  function telDetail(x, L, lancer) {
    if (x.prep) return `<div class="dv-top">${L.length > 1 ? `<button type="button" class="ghost dv-back" data-dv="bureau">‹ Tous</button>` : ""}${pillHTML([x])}<span style="flex:1"></span><button type="button" class="ghost" data-dv="close">Fermer</button></div><h2 class="tl-h">${E(x.c.entreprise || "Offre")}</h2>
      <div class="tl-sub">${E(x.c.poste || "")}</div><div class="tl-scroll">${accordHTML([x])}${cvHTML()}${prepVue(x)}</div>`;
    if (!ongletChoisi) onglet = ongletAuto(x);
    const et = etatOf(x), N = nbEtapes(x), n = avance(x), ko = besoin(x), idx = Math.max(0, L.indexOf(x));
    const c0 = et === "ok" ? N : Math.max(0, n - 1); // étapes finies avant l'étape en cours
    const segs = Array.from({ length: N }, (_, i) => `<i class="${i < c0 ? "ok" : i === c0 && ko ? "ko" : i === c0 && et === "run" ? "run" : ""}"></i>`).join("");
    const lab = (x.dc ? ETAPES_DC : ETAPES)[Math.min(c0, N - 1)];
    const t0 = x.e.debut, t1 = et === "ok" || et === "ko" ? x.e.fin : null;
    const tm = t0 && et !== "wait" && et !== "stop" ? `<span class="tm" data-t0="${E(t0)}" ${t1 ? `data-t1="${E(t1)}"` : ""}>${dureeTxt((t1 ? new Date(t1) : Date.now()) - new Date(t0))}</span>` : "";
    const lt = laneTexte(x, "lettre"), cv = laneTexte(x, "cv");
    const O = [["form", x.dc ? "Dossier" : isMail(x, brState(x)) ? "Mail" : "Formulaire"], ["lettre", (x.dc ? "Mail" : "Lettre") + (lt.fini ? " ✓" : "")], ["cv", "CV" + (cv.fini ? " ✓" : "")], ["etapes", "Étapes"]];
    const vueH = onglet === "lettre" ? docVue(x, "lettre", et) : onglet === "cv" ? docVue(x, "cv", et) : onglet === "etapes" ? lanePost(x) : browserHTML(x, agentsOf(x, idx), et) + suitHTML(x, et);
    const retour = L.length > 1 ? `<button type="button" class="ghost dv-back" data-dv="bureau">‹ Tous</button>` : "";
    return `<div class="dv-top">${retour}${pillHTML([x])}<span style="flex:1"></span><button type="button" class="ghost" data-dv="close">Fermer</button></div><h2 class="tl-h">${E(x.c.entreprise || "Offre")}</h2>
      <div class="tl-sub">${E([x.c.poste, x.e.via].filter(Boolean).join(" · "))}${tm ? " · " + tm : ""}</div>
      <div class="tl-scroll">${telephoneHTML([x])}${ko ? stopHTML(x, false) : pauseHTML(x)}<div class="tl-prog">${segs}</div><div class="tl-pl"><span>${et === "ok" ? "Terminé" : et === "run" && !n ? "Préparation : ta lettre et ton CV" : et === "run" || ko ? `Étape ${c0 + 1} sur ${N} : ${E(lab.charAt(0).toLowerCase() + lab.slice(1))}` : attendChrome(x) ? E(window.jobelloTexteNavigateur(x.e)) : "Pas encore commencée"}</span></div>
      <div class="tl-seg">${O.map(([k, l]) => `<button type="button" class="${onglet === k ? "on" : ""}" data-dv="onglet" data-o="${k}">${E(l)}</button>`).join("")}</div>
      <div class="tl-view">${vueH}</div>
      <div class="dv-foot">${lancer}${x.file ? "" : `<button type="button" class="ghost small" data-dv="fiche" data-id="${E(x.id)}">Ouvrir la fiche</button>`}</div></div>`;
  }
  function drawTel(ov, L, lancer) {
    ov.classList.add("tl-ov");
    const yAvant = ov.querySelector(".tl-scroll")?.scrollTop || 0;
    if (!L.length) { ov.innerHTML = `<div class="dv-top"><span class="dv-live off"><i></i>PAUSE</span><h2>Mes agents</h2><button type="button" class="ghost" data-dv="close">Fermer</button></div><div class="dv-none">${arretHTML()}${cvHTML()}<b>Aucun agent au travail</b><span>${window.jobelloCoachPlus?.() || window.jobelloIsOwner?.() ? "Fais glisser des offres à droite : tu verras ici les agents écrire ta lettre, adapter ton CV et postuler." : "Fais glisser des offres à droite : tu verras ici ta lettre et ton CV se préparer. C'est toi qui envoies."}</span><button type="button" class="primary" data-dv="swipe">Faire glisser des offres</button></div>`; return; }
    const seule = L.length === 1, x = vue === "detail" || seule ? L.find((i) => i.id === sel) || (seule ? L[0] : null) : null;
    const cle = x ? "d:" + x.id + ":" + onglet : "liste", y = ov.dataset.tlCle === cle ? yAvant : 0; // nouvel écran : on repart du haut
    ov.dataset.tlCle = cle;
    ov.innerHTML = x ? telDetail(x, L, lancer) : telListe(L, lancer);
    const sc = ov.querySelector(".tl-scroll"); if (sc) sc.scrollTop = y;
    flotBas();
    ov.querySelectorAll(".dv-paper[data-k],.dv-paper-mini[data-k]").forEach((el) => { const k = el.dataset.k, c = cible[k]; if (c) { const n = Math.min(shown[k] ?? 0, c.texte.length); el.innerHTML = paperHTML(c.texte, c.type, n, c.fini); el.dataset.done = n >= c.texte.length ? String(c.texte.length) + c.fini : ""; } });
    placeCursors();
  }
  function chefLine(x) {
    const J = jr(x, "chef"), last = J[J.length - 1];
    if (last) return `<b>Chef d'orchestre</b> · ${E(last.t)} <span class="muted">(${hm(last.le)})</span>`;
    if (x.attente) return "En attente de ton accord pour Claude.";
    if (attendChrome(x)) return E(window.jobelloTexteNavigateur(x.e)) + ".";
    if (x.prep) return "En préparation : ta lettre et ton CV s'écrivent, puis ton agent l'envoie.";
    if (x.file) return "En file : les agents la prendront à leur prochain départ.";
    return E([x.c.poste, x.c.ville].filter(Boolean).join(" · "));
  }
  function draw() {
    if (!open) return;
    const ov = document.getElementById("dv-ov"); if (!ov) return;
    const L = items();
    // le dossier est prêt : sa ligne « en préparation » devient la candidature, on reste dessus
    if (sel && sel.startsWith("g:") && !L.some((i) => i.id === sel)) { const s = L.find((i) => !i.file && i.c.lien === sel.slice(2)); if (s) { sel = s.id; onglet = "form"; ongletChoisi = false; } }
    const x = L.find((i) => i.id === sel) || L[0];
    if (x) sel = x.id;
    try { majFeuille(L); } catch {}
    const enCours = L.some((i) => etatOf(i) === "run");
    const nPause = L.filter(enPause).length, nRep = L.filter(reprise).length;
    const toutFini = !enCours && L.length && !nPause && L.every((i) => !i.file && ["ok", "stop", "ko"].includes(etatOf(i)));
    const finA = toutFini ? L.map((i) => i.e.fin).filter(Boolean).sort().pop() : "";
    const nOk = L.filter((i) => etatOf(i) === "ok").length;
    const sub = enCours ? ((R) => `${R.length} candidature${R.length > 1 ? "s" : ""} en cours${R.every((i) => i.e?.agent === "coachplus") ? "" : " sur ton ordinateur"}`)(L.filter((i) => etatOf(i) === "run")) : toutFini ? `Terminé${finA ? " à " + hm(finA) : ""} : ${nOk} envoyée${nOk > 1 ? "s" : ""}, plus aucun agent au travail` : passage && ago(passage.le) < 2 * 3600e3 ? (passage.chrome === false ? "Ton ordinateur n'était pas joignable : allume-le et ouvre Chrome" : `Dernier passage à ${hm(passage.le)} · ${passage.texte || ""}`) : L.length && L.every((i) => i.attente) ? "En attente de ton accord" : L.length && L.every((i) => i.prep) ? (L.some((i) => i.encours) ? "Ton dossier se prépare" : "Dossiers en attente de préparation") : nPause ? [nRep && `${nRep} envoi${nRep > 1 ? "s" : ""} en pause`, nPause - nRep && `${nPause - nRep} mis de côté`].filter(Boolean).join(" · ") : L.length ? "Les agents n'ont pas encore démarré" : "";
    const A = window.jobelloAgents || {};
    const lancer = !enCours && L.some((i) => i.file || ["valide"].includes(i.e.statut)) && A.lancerMode && A.lancerMode() && !A.occupe() ? `<a class="btn primary" href="${E(A.tacheURL())}" target="_blank" rel="noopener" data-lancer>⚡ Lancer mes agents maintenant</a>` : "";
    if (tel()) { if (!L.some((i) => i.id === sel)) vue = "bureau"; return drawTel(ov, L, lancer); }
    ov.classList.remove("tl-ov");
    const head = `<div class="dv-top"><h2><span class="dv-live${enCours || enRoute(L) ? "" : " off"}"><i></i>${enCours ? "EN DIRECT" : toutFini ? "TERMINÉ" : enRoute(L) ? "EN COURS" : "PAUSE"}</span>Mes agents</h2><span class="dv-sub">${E(sub)}</span>${arreterHTML()}<button type="button" class="ghost" data-dv="close">Fermer</button></div>`;
    if (x && vue === "bureau") {
      const yW = ov.querySelector(".bu-wall")?.scrollTop || 0, yO = ov.scrollTop; // garder la position quand l'écran se met à jour
      const stops = L.filter(besoin).filter((i) => !i.file).map((i) => stopHTML(i, true)).join("");
      // pauses et envois anciens : en lignes, sans les trois fenêtres
      const vieux = (i) => enPause(i) || (etatOf(i) === "ok" && ago(i.e.fin) > FINI_MS);
      const lignes = (t, A) => A.length ? `<div class="tl-sec">${t}</div>${A.map(rowHTML).join("")}` : "";
      const reste = lignes("Envoyées", L.filter((i) => vieux(i) && !enPause(i))) + lignes("En pause", L.filter(reprise)) + lignes("Mis de côté", L.filter(deCote));
      ov.innerHTML = head + arretHTML() + cvHTML() + accordHTML(L) + telephoneHTML(L) + (stops ? `<div class="bu-stops">${stops}</div>` : "") + bureauHTML(L.filter((i) => !vieux(i)), L) + (reste ? `<div>${reste}</div>` : "") + `<div class="dv-foot">${lancer}</div>`;
      const w = ov.querySelector(".bu-wall"); if (w) w.scrollTop = yW; ov.scrollTop = yO;
      ov.querySelectorAll(".dv-paper-mini[data-k]").forEach((el) => { const k = el.dataset.k, c = cible[k]; if (c) { const n = Math.min(shown[k] ?? 0, c.texte.length); el.innerHTML = paperHTML(c.texte, c.type, n, c.fini); el.dataset.done = n >= c.texte.length ? String(c.texte.length) + c.fini : ""; el.scrollTop = el.scrollHeight; } });
      placeCursors(); return;
    }
    if (!x) { ov.innerHTML = head + `<div class="dv-none">${arretHTML()}${cvHTML()}<span class="big">📨</span><b>Aucun agent au travail</b><span>${window.jobelloCoachPlus?.() || window.jobelloIsOwner?.() ? "Fais glisser des offres à droite : tu verras ici les agents écrire ta lettre, adapter ton CV et postuler." : "Fais glisser des offres à droite : tu verras ici ta lettre et ton CV se préparer. C'est toi qui envoies."}</span><button type="button" class="primary" data-dv="swipe">Faire glisser des offres</button></div>`; return; }
    const tabs = `<div class="dv-tabs"><button type="button" class="dv-tab" data-dv="bureau">← Tous mes agents</button>` + (L.length > 1 ? `${L.map((i) => `<button type="button" class="dv-tab${i.id === sel ? " on" : ""}" data-dv="sel" data-id="${E(i.id)}"><span class="d ${etatOf(i)}"></span>${E(i.c.entreprise || "Offre")}</button>`).join("")}` : "") + `</div>`;
    const scroll = {}; ov.querySelectorAll(".dv-paper[data-k],.dv-steps").forEach((el, i) => (scroll[i] = el.scrollTop));
    ov.innerHTML = head + tabs + `<p class="dv-chef"><b>${E(x.c.entreprise || "Offre")}</b> · ${E(x.c.poste || "")}<br>${x.prep ? "" : chefLine(x)}</p>${besoin(x) && !x.file ? stopHTML(x, false) : pauseHTML(x)}
      ${x.prep ? prepVue(x) : `<div class="dv-grid">${laneDoc(x, "lettre")}${laneDoc(x, "cv")}${lanePost(x)}</div>`}
      <div class="dv-foot">${lancer}${x.file ? "" : `<button type="button" class="ghost small" data-dv="fiche" data-id="${E(x.id)}">Ouvrir la fiche</button>`}</div>`;
    ov.querySelectorAll(".dv-paper[data-k]").forEach((el) => { const k = el.dataset.k, c = cible[k]; if (c) { const n = Math.min(shown[k] ?? 0, c.texte.length); el.innerHTML = paperHTML(c.texte, c.type, n, c.fini); el.dataset.done = n >= c.texte.length ? String(c.texte.length) + c.fini : ""; } });
    ov.querySelectorAll(".dv-steps").forEach((el) => (el.scrollTop = el.scrollHeight));
  }
  function openDirect(id) {
    let ov = document.getElementById("dv-ov");
    if (!ov) { ov = document.createElement("div"); ov.id = "dv-ov"; ov.className = "dv-ov"; document.body.appendChild(ov); }
    ov.hidden = false; open = true; vue = "bureau"; if (typeof id === "string" && id) { if (sel !== id) { onglet = "form"; ongletChoisi = false; } sel = id; vue = "detail"; } try { lockScroll(); } catch {}
    try { if (typeof live !== "undefined" && live) { if (live.state === "done") live = null; drawLive(); } } catch {}
    const b = document.getElementById("jb-dispo"); if (b && /^Dossier prêt/.test(b.dataset.titre || "")) b.remove();
    draw();
  }
  function closeDirect() {
    const ov = document.getElementById("dv-ov"); if (ov) { ov.hidden = true; ov.innerHTML = ""; }
    open = false; fermerFeuille(); try { unlockScroll(); } catch {}
    try { if (live && live.state === "done") live = null; drawLive(); } catch {} // préparation encore en cours : son panneau revient
    try { if (new URLSearchParams(location.search).has("direct")) history.replaceState(null, "", location.pathname + location.hash); } catch {}
  }
  window.jobelloDirect = openDirect;
  window.jobelloDirectMaj = () => { drawBouton(); draw(); };
  // l'agent attend la personne sur cette candidature (page ouverte, connexion, plus de nouvelles)
  window.jobelloAgentAToi = (c) => besoin({ c, e: c.envoi || {}, d: directs[c.id] || {} });
  window.jobelloDirectData = (m) => { directs = m || {}; draw(); }; // pour les essais de l'écran

  /* Bouton « Regarder en direct » au-dessus de « Mes agents » sur l'accueil */
  function drawBouton() {
    const p = document.getElementById("ag-panel"); if (!p || !ready()) return;
    const L = items(), ecrit = L.some((i) => i.encours), run = ecrit || L.some((i) => etatOf(i) === "run" && !besoin(i));
    let b = document.getElementById("ag-direct");
    // tout est fini (ou mis de côté) : rien à regarder en direct
    if (!L.some((x) => auTravail(x) || besoin(x) || enPause(x) && attendCompte(x))) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement("button"); b.type = "button"; b.id = "ag-direct"; b.dataset.dv = "open"; }
    // « Mes agents » affiché : un seul accès, sur sa ligne de titre
    const tete = p.querySelector(".ag-list") ? p.querySelector(".row.between") : null;
    if (tete) {
      b.className = "small ag-voir";
      const court = run ? `<span class="dv-live"><i></i>EN DIRECT</span> Regarder ›` : "Voir en direct ›";
      if (b.innerHTML !== court) b.innerHTML = court;
      if (b.parentNode !== tete) tete.appendChild(b);
      return;
    }
    b.className = "ag-direct";
    const html = `<span class="dv-live${run ? "" : " off"}"><i></i>${run ? "EN DIRECT" : "VOIR"}</span><span class="tx"><b>Regarder mes agents en direct</b><small>${ecrit ? "Lettre, CV et candidature s'écrivent en ce moment" : run ? "Ton agent envoie en ce moment" : "La lettre, le CV et chaque étape de la candidature"}</small></span><span class="ch">›</span>`;
    if (b.innerHTML !== html) b.innerHTML = html;
    if (b.parentNode !== p) p.appendChild(b);
  }

  document.addEventListener("click", (e) => {
    const s = e.target.closest && e.target.closest("[data-dv]"); if (!s) return;
    e.preventDefault(); e.stopPropagation();
    const a = s.dataset.dv;
    // 30/12/2026 (passe) : le 2e appui d'un double appui tombait sur « J'ai envoyé moi-même » de la feuille qui s'ouvrait
    if (Date.now() - feuilleLe < 600 && s.closest("#ts-fond")) return;
    if (a === "open") return openDirect(s.dataset.id);
    if (a === "close") return closeDirect();
    if (a === "sel") { if (sel !== s.dataset.id) { onglet = "form"; ongletChoisi = false; } sel = s.dataset.id; vue = "detail"; return draw(); }
    if (a === "onglet") { onglet = s.dataset.o || "form"; ongletChoisi = true; return draw(); }
    if (a === "bureau") { vue = "bureau"; return draw(); }
    if (a === "atoi" || a === "prendre" || a === "main") { const x = items().find((i) => i.id === s.dataset.id); if (x && enFenetre(x)) { fermerFeuille(); return window.jobelloPrendsLaMain(x.id, { main: mainOf(x), entreprise: x.c.entreprise, poste: x.c.poste, agent: "coachplus" }); } }
    if (a === "atoi") { ouvrirFeuille(s.dataset.id); const x = items().find((i) => i.id === s.dataset.id); if (x && aFaireIci(x) && !doublon(x) && !partie(x) && pageIci(x)) ouvrirPage(pageIci(x), x.id); return; }
    // l'agent garde déjà la page ouverte sur le serveur : on passe par là (même page), sans le mettre en pause
    if (a === "prendre") { const x = items().find((i) => i.id === s.dataset.id); if (x && prenable(x)) ouvrirFeuille(x.id, mainOf(x) ? "" : "demande"); return; }
    if (a === "prendre-ok") return prendreLaMain(s.dataset.id, s);
    if (a === "page") { const x = items().find((i) => i.id === s.dataset.id), u = x && (priseEtat ? urlSite(x) : pageIci(x));
      // en attente de Chrome : d'abord la pause, sinon l'ordinateur pourrait l'envoyer pendant que la personne la fait
      if (x && !priseEtat && auNavigateur(x) && prenable(x)) return prendreLaMain(x.id, s);
      if (u) ouvrirPage(u, x.id); return; }
    if (a === "envoye" || a === "relancer") {
      const id = s.dataset.id, x = items().find((i) => i.id === id);
      if (!x || s.disabled) return;
      if (!window.jobelloApresBlocage) { try { toast("Mets l'appli à jour, puis réessaie."); } catch {} return; }
      if (a === "relancer" && /peut-être déjà parti/i.test(x.e.raison || "") && !confirm("Ta candidature est peut-être déjà partie. Tu as regardé tes mails ? Relancer quand même ?")) return;
      s.disabled = true;
      return window.jobelloApresBlocage(a === "envoye" ? "fait" : "retry", id, collee, priseEtat === "faite").then((ok) => { if (ok) { if (feuilleId === id) fermerFeuille(); draw(); } else s.disabled = false; }, () => { s.disabled = false; });
    }
    if (a === "pdf") { if (typeof downloadDoc === "function") downloadDoc(s.dataset.doc, s); return; }
    if (a === "cv") { closeDirect(); openDoc(null, "cv"); return; }
    if (a === "accord") { window.jobelloReprendreGardees?.(true); return; }
    if (a === "arreter-agent") { if (window.jbTropTot?.("arreter")) return; return Promise.resolve(window.jobelloArreterAgent?.()).then(() => draw()); }
    if (a === "relancer-agent") { closeDirect(); window.jobelloRelancerAgent?.(); return; }
    if (a === "sur-telephone") { window.jobelloTelephone?.lancer(); return; }
    if (a === "feuille-x") return fermerFeuille();
    if (a === "main") { const id = s.dataset.id; fermerFeuille(); const x = items().find((i) => i.id === id), m = x && mainOf(x); if (window.jobelloPrendsLaMain && m) window.jobelloPrendsLaMain(id, { main: m, entreprise: x.c.entreprise, poste: x.c.poste, agent: "coachplus" }); else { try { toast(m ? "Mets l'appli à jour pour faire l'étape toi-même." : "La page n'est plus ouverte : ton agent a repris ou le temps est écoulé."); } catch {} } return; }
    if (a === "fiche") { fermerFeuille(); closeDirect(); try { openCand(s.dataset.id); } catch {} return; }
    if (a === "swipe") { closeDirect(); document.querySelector('[data-sw="open"]')?.click(); }
  }, true);
  document.addEventListener("keydown", (e) => {
    if (feuilleId && e.key === "Escape") return fermerFeuille();
    if (open && e.key === "Escape") closeDirect();
    if (open && (e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("tl-stop")) { e.preventDefault(); e.target.click(); }
  });

  const _render = render;
  render = function () { const r = _render.apply(this, arguments); try { clearTimeout(render.dvT); render.dvT = setTimeout(() => { drawBouton(); draw(); }, 60); } catch {} return r; };

  let hooked = false;
  (function hook() {
    if (!(typeof state !== "undefined" && state && state.db)) return setTimeout(hook, 800);
    if (hooked) return; hooked = true;
    state.db.collection("direct").onSnapshot((snap) => { const m = {}; snap.docs.forEach((d) => (m[d.id] = d.data())); directs = m; try { drawBouton(); draw(); } catch {} }, () => {});
    state.db.doc("demandes/envois").onSnapshot((snap) => { passage = snap.exists ? snap.data().passage || null : null; try { draw(); } catch {} }, () => {});
    if (new URLSearchParams(location.search).has("direct")) (function go(k) { if (ready()) openDirect(); else if (k < 40) setTimeout(() => go(k + 1), 500); })(0);
  })();
})();
