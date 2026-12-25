execute as @a[scores={mxExit=1..}] run tag @s remove mxHere
# After an unclean stop a saved profile can still carry last session's seat. Treat it as a new arrival.
execute as @a unless score @s mxBoot = #boot mxSys run tag @s remove mxHere
execute as @a[tag=!mxHere] run function mx:player/arrive
scoreboard players remove @a[scores={mxWait=1..}] mxWait 1
execute as @a[scores={mx=..-1}] run function mx:player/menu
execute as @a[scores={mx=1..}] run function mx:player/menu
scoreboard players enable @a mx
function mx:roster
scoreboard players add #tick mxSys 1
execute if score #tick mxSys matches 20.. run scoreboard players set #tick mxSys 0
execute if score #tick mxSys matches 0 run function mx:beacons
# A snapshot prevents two transitions in one tick.
scoreboard players operation #dispatch mxSys = #state mxSys
execute if score #dispatch mxSys matches 0 run function mx:phase/lobby
execute if score #dispatch mxSys matches 1 run function mx:phase/countdown
execute if score #dispatch mxSys matches 2 run function mx:phase/live
execute if score #dispatch mxSys matches 3 run function mx:phase/result
execute if score #dispatch mxSys matches 4 run function mx:phase/missing
execute if score #dispatch mxSys matches 1..2 unless score #blue mxSys = #need mxSys run function mx:phase/pause
# One attacker against one to four defenders. They can come and go while one of them stays.
execute if score #dispatch mxSys matches 1..2 if score #red mxSys matches 0 run function mx:phase/pause
kill @e[type=minecraft:item]
