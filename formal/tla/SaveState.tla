---------------------------- MODULE SaveState ----------------------------
(* Saving, autosaving and opening, in one tab: src/app/documents.js,
   src/app/edit-handlers.js (undo) and createDocumentSession in
   src/host/browser-host.js.

   A score is named by its document and the number of edits in it, so any two
   different scores differ.  Opening takes two steps: the host takes the new
   file (HostOpen), then the editor shows it (AppOpen).

   The three guards are what the fix added.  With one of them FALSE, TLC must
   find a counterexample:
     KeepEdits   a save clears "unsaved" only if nothing changed meanwhile
     OwnFile     a save writes only the file of the score it serialized
     LateMark    undo marks the score changed after the engine answered     *)
EXTENDS Naturals

CONSTANTS KeepEdits, OwnFile, LateMark

VARIABLES screen,    \* the score in the editor: <<doc, edits>>
          hostDoc,   \* the file Save writes into
          disk,      \* per file, the score in it
          dirty, draft, timer,
          save,      \* the save in flight, or None
          undoing    \* TRUE while the engine works on an undo

vars == <<screen, hostDoc, disk, dirty, draft, timer, save, undoing>>

Docs == {1, 2}
MaxEdits == 3
None == <<0, 0>>

Init ==
    /\ screen = <<1, 0>> /\ hostDoc = 1 /\ disk = [d \in Docs |-> <<d, 0>>]
    /\ dirty = FALSE /\ draft = None /\ timer = FALSE /\ save = None /\ undoing = FALSE

Changed(score) == <<score[1], score[2] + 1>>

Edit ==
    /\ screen[2] < MaxEdits /\ ~undoing /\ hostDoc = screen[1]
    /\ screen' = Changed(screen) /\ dirty' = TRUE /\ timer' = TRUE
    /\ UNCHANGED <<hostDoc, disk, draft, save, undoing>>

\* An undo is one more change. The editor's score changes when the engine answers.
UndoClick ==
    /\ screen[2] < MaxEdits /\ ~undoing /\ hostDoc = screen[1]
    /\ undoing' = TRUE
    /\ IF LateMark THEN UNCHANGED <<dirty, timer>> ELSE dirty' = TRUE /\ timer' = TRUE
    /\ UNCHANGED <<screen, hostDoc, disk, draft, save>>

UndoDone ==
    /\ undoing /\ undoing' = FALSE /\ screen' = Changed(screen)
    /\ IF LateMark THEN dirty' = TRUE /\ timer' = TRUE ELSE UNCHANGED <<dirty, timer>>
    /\ UNCHANGED <<hostDoc, disk, draft, save>>

Autosave ==
    /\ timer /\ timer' = FALSE
    /\ draft' = IF dirty THEN screen ELSE draft
    /\ UNCHANGED <<screen, hostDoc, disk, dirty, save, undoing>>

BeginSave ==
    /\ save = None
    /\ save' = screen
    /\ UNCHANGED <<screen, hostDoc, disk, dirty, draft, timer, undoing>>

FinishSave ==
    /\ save # None /\ save' = None
    /\ IF OwnFile /\ save[1] # hostDoc
       THEN UNCHANGED <<disk, dirty, draft, timer>>          \* a new target instead
       ELSE /\ disk' = [disk EXCEPT ![hostDoc] = save]
            /\ IF screen[1] = save[1] /\ (KeepEdits => screen = save)
               THEN dirty' = FALSE /\ draft' = None /\ timer' = FALSE
               ELSE UNCHANGED <<dirty, draft, timer>>
    /\ UNCHANGED <<screen, hostDoc, undoing>>

\* The user has agreed to discard unsaved changes.
HostOpen ==
    /\ hostDoc = screen[1] /\ hostDoc = 1 /\ ~undoing
    /\ hostDoc' = 2
    /\ UNCHANGED <<screen, disk, dirty, draft, timer, save, undoing>>

AppOpen ==
    /\ hostDoc # screen[1] /\ ~undoing
    /\ screen' = disk[hostDoc] /\ dirty' = FALSE /\ draft' = None /\ timer' = FALSE
    /\ UNCHANGED <<hostDoc, disk, save, undoing>>

Next == Edit \/ UndoClick \/ UndoDone \/ Autosave \/ BeginSave \/ FinishSave \/ HostOpen \/ AppOpen

Spec == Init /\ [][Next]_vars

----------------------------------------------------------------------------
\* A score shown as saved is the one in its file.
SavedIsOnDisk == (~dirty /\ ~undoing) => disk[screen[1]] = screen

\* Once the autosave has run, unsaved work is in the draft.
DirtyHasDraft == (dirty /\ ~timer /\ ~undoing /\ hostDoc = screen[1]) => draft = screen

\* A file only ever holds its own score.
FilesKeepTheirScore == \A d \in Docs : disk[d][1] = d
=============================================================================
