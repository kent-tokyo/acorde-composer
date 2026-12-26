/-!
A drawing sent as changes to the one on screen.

Mirrors `diffChildren` (`src/engine/svg-patch.js`): each element of the new
drawing is either new markup or one of the old elements, and neighbouring old
elements are sent as one run. `patchScore` (`src/app/score-view.js`) reads the
runs back.
-/

namespace Composer

inductive Op where
  | fresh (markup : String)
  | run (first count : Nat)
  deriving Repr, DecidableEq

/-- What the editor builds from the old elements and the changes. -/
def expand (old : List String) : List Op → List String
  | [] => []
  | .fresh m :: rest => m :: expand old rest
  | .run first count :: rest => (old.drop first).take count ++ expand old rest

/-- The index of an unused old element with this markup. -/
def pick (old : List String) (used : List Nat) (child : String) : Option Nat :=
  (List.range old.length).find? fun i => old[i]? == some child && !used.contains i

/-- One op per new element, reusing an old one where there is one. -/
def choose (old : List String) : List Nat → List String → List Op
  | _, [] => []
  | used, child :: rest =>
    match pick old used child with
    | some i => .run i 1 :: choose old (i :: used) rest
    | none => .fresh child :: choose old used rest

/-- Join a run to the one that continues it. -/
def join : List Op → List Op
  | [] => []
  | op :: rest =>
    match op, join rest with
    | .run a n, .run b m :: tail =>
      if b = a + n then .run a (n + m) :: tail else .run a n :: .run b m :: tail
    | op, joined => op :: joined

def diff (old new : List String) : List Op := join (choose old [] new)

theorem expand_cons (old : List String) (op : Op) {a b : List Op}
    (h : expand old a = expand old b) : expand old (op :: a) = expand old (op :: b) := by
  cases op <;> simp only [expand, h]

theorem expand_join (old : List String) (ops : List Op) :
    expand old (join ops) = expand old ops := by
  induction ops with
  | nil => rfl
  | cons op rest ih =>
    unfold join
    split
    · rename_i a n b m tail h
      rw [h] at ih
      split
      · rename_i adjacent
        subst adjacent
        simp only [expand] at ih ⊢
        rw [List.take_add, List.drop_drop, List.append_assoc, ih]
      · simp only [expand] at ih ⊢
        rw [ih]
    · exact expand_cons old _ ih

theorem expand_choose (old new : List String) (used : List Nat) :
    expand old (choose old used new) = new := by
  induction new generalizing used with
  | nil => rfl
  | cons child rest ih =>
    unfold choose
    split
    · rename_i i h
      have found := List.find?_some h
      simp only [Bool.and_eq_true, beq_iff_eq] at found
      obtain ⟨lt, eq⟩ := List.getElem?_eq_some_iff.mp found.1
      rw [expand, ih, List.drop_eq_getElem_cons lt, eq]
      rfl
    · rw [expand, ih]

/-- Applying the changes gives the new drawing, whatever the old one was. -/
theorem expand_diff (old new : List String) : expand old (diff old new) = new := by
  rw [diff, expand_join, expand_choose]

end Composer
