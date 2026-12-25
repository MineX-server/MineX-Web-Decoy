# The director calls this for a defender who has nobody to fight yet.
tag @s remove mxSeat
tag @s remove mxGame
tag @s add mxLobby
team leave @s
scoreboard players set @s mxSlot 0
gamemode adventure @s
clear @s
effect clear @s
effect give @s minecraft:resistance infinite 4 true
effect give @s minecraft:saturation infinite 0 true
attribute @s minecraft:movement_speed base reset
attribute @s minecraft:jump_strength base reset
title @s clear
execute if entity @s[name=MxRed1] run tp @s -1.5 80 81 180 0
execute if entity @s[name=MxRed2] run tp @s 0.5 80 81 180 0
execute if entity @s[name=MxRed3] run tp @s 2.5 80 81 180 0
execute if entity @s[name=MxRed4] run tp @s 4.5 80 81 180 0
