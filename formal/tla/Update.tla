------------------------------ MODULE Update ------------------------------
(* A new build reaching tabs that are open: src/sw.js and
   src/host/app-updates.js.

   A page is made of one build.  It loads more files later (the engine worker
   after a restart or for engraving, fonts), and the active service worker
   answers with those of its own build, so an open page must be of that build.

   With OnlyWhenAlone FALSE, TLC must find a counterexample: "Update now"
   takes over although other tabs still run the old build.                  *)
EXTENDS Naturals

CONSTANT OnlyWhenAlone

VARIABLES active,    \* the build whose worker answers
          waiting,   \* a newer build that is installed, or 0
          page       \* per tab, the build it was loaded from, or 0 when closed

vars == <<active, waiting, page>>

Tabs == {"a", "b", "c"}
Builds == 3

Init == active = 1 /\ waiting = 0 /\ page = [t \in Tabs |-> 0]

Deploy ==
    /\ active < Builds /\ waiting < Builds
    /\ waiting' = (IF waiting = 0 THEN active ELSE waiting) + 1
    /\ UNCHANGED <<active, page>>

\* Opening or reloading.
Load(t) == page' = [page EXCEPT ![t] = active] /\ UNCHANGED <<active, waiting>>

Close(t) == page' = [page EXCEPT ![t] = 0] /\ UNCHANGED <<active, waiting>>

\* The browser activates a waiting worker once no tab uses the old one.
ActivateIdle ==
    /\ waiting # 0 /\ \A t \in Tabs : page[t] = 0
    /\ active' = waiting /\ waiting' = 0 /\ UNCHANGED page

\* "Update now" in tab t, which then reloads.
UpdateNow(t) ==
    /\ waiting # 0 /\ page[t] # 0
    /\ OnlyWhenAlone => \A u \in Tabs \ {t} : page[u] = 0
    /\ active' = waiting /\ waiting' = 0
    /\ page' = [page EXCEPT ![t] = waiting]

Next == Deploy \/ ActivateIdle \/ \E t \in Tabs : Load(t) \/ Close(t) \/ UpdateNow(t)

Spec == Init /\ [][Next]_vars

----------------------------------------------------------------------------
OneBuildPerPage == \A t \in Tabs : page[t] \in {0, active}
=============================================================================
