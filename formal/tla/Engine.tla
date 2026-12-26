------------------------------ MODULE Engine ------------------------------
(* The engine worker being replaced, and drawings sent as changes to the one
   on screen: src/engine/engine-client.js, src/engine/engine-worker.js with
   svg-patch.js, and src/render-coordinator.js.

   With UniqueRevisions FALSE (a new worker numbers its drawings from the
   start again), TLC must find a counterexample.                            *)
EXTENDS Naturals, Sequences

CONSTANT UniqueRevisions

VARIABLES session,   \* the score the client holds, to give a new worker
          engine,    \* the score in the worker, or 0 when it has none
          queue,     \* requests sent and not yet answered, oldest first
          last,      \* the drawing the worker diffs against: <<revision, score>>
          counter,   \* revisions handed out by the worker
          shown,     \* the drawing on screen: <<revision, score>>
          restarts

vars == <<session, engine, queue, last, counter, shown, restarts>>

MaxScore == 3
MaxRevision == 8
None == <<0, 0>>

Init ==
    /\ session = 1 /\ engine = 1 /\ queue = <<>> /\ last = None
    /\ counter = 0 /\ shown = None /\ restarts = 0

Send(op) ==
    /\ Len(queue) < 2 /\ queue' = Append(queue, op)
    /\ UNCHANGED <<session, engine, last, counter, shown, restarts>>

Edit ==
    /\ queue # <<>> /\ Head(queue) = "edit" /\ engine \in 1..(MaxScore - 1)
    /\ engine' = engine + 1 /\ session' = engine + 1
    /\ queue' = Tail(queue)
    /\ UNCHANGED <<last, counter, shown, restarts>>

\* The score a restarted worker is given back.
Restore ==
    /\ queue # <<>> /\ Head(queue) = "restore"
    /\ engine' = session /\ queue' = Tail(queue)
    /\ UNCHANGED <<session, last, counter, shown, restarts>>

\* The worker draws; the editor shows it, or drops it (another score was
\* loaded meanwhile).  A drawing based on what is on screen is applied as
\* changes to it.
Render(show) ==
    /\ queue # <<>> /\ Head(queue) = "render" /\ engine # 0 /\ counter < MaxRevision
    /\ counter' = counter + 1
    /\ last' = <<counter + 1, engine>>
    /\ shown' = IF show THEN <<counter + 1, engine>> ELSE shown
    /\ queue' = Tail(queue)
    /\ UNCHANGED <<session, engine, restarts>>

\* The worker stops answering or traps.
Restart ==
    /\ restarts < 2 /\ restarts' = restarts + 1
    /\ engine' = 0 /\ queue' = <<"restore">> /\ last' = None
    /\ counter' = IF UniqueRevisions THEN counter ELSE 0
    /\ UNCHANGED <<session, shown>>

Next ==
    \/ \E op \in {"edit", "render"} : Send(op)
    \/ Edit \/ Restore \/ Restart \/ \E show \in BOOLEAN : Render(show)

Spec == Init /\ [][Next]_vars

----------------------------------------------------------------------------
\* With nothing in flight, the worker holds the client's score.
EngineHasScore == queue = <<>> => engine = session

\* Changes are only applied to the drawing they were made from: a revision
\* that both sides know names the same drawing.
PatchHasItsBase == (last # None /\ shown[1] = last[1]) => shown = last
=============================================================================
