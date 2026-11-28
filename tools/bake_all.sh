#!/bin/sh
# Re-bake the fighter sprite sheets from the Spriter .scml rigs, then rebuild js/fighters.js.
# usage: tools/bake_all.sh /path/to/assets2/creature      (run from the project root)
C="$1"; B="python3 tools/scml_bake.py"; O=assets/fighters; mkdir -p $O
# --h = height in pixels of the idle pose (1 px = 1 design unit); --flip = bake facing left (enemies)
for n in 1 2; do $B "$C/forest_ranger/Forest_Ranger_$n/PNG/Vector Parts/Animations.scml" $O/ranger$n 0 12 --h=250 idle=Idle walk=Walking run=Running attack=Shooting throw=Throwing hurt=Hurt die=Dying; done
$B "$C/forest_ranger/Forest_Ranger_3/PNG/Vector Parts/Animations.scml" $O/ranger3 0 12 --h=250 idle=Idle walk=Walking run=Running attack=Slashing throw=Throwing hurt=Hurt die=Dying
for n in 1 2; do $B "$C/satyr/Satyr_0$n/Vector Parts/Animations.scml" $O/satyr$n 0 12 --h=200 --flip idle=Idle walk=Walking attack=Attacking hurt=Hurt die=Dying; done
$B "$C/golem/Golem_01/Vector Parts/Animations.scml" $O/golem1 0 12 --h=250 --flip idle=Idle walk=Walking attack=Attacking hurt=Hurt die=Dying
# Boar King: the rig has 4 views, we use the left-facing one; its Dying anim is a front view, so the game topples the Hurt pose instead
$B "$C/Boar King/PNG/Vector Parts/Animations.scml" $O/boar 0 12 --h=400 idle="Left - Idle" walk="Left - Walking" attack="Left - Attacking" hurt="Left - Hurt" die="Left - Hurt"
python3 tools/gen_fighters_js.py
