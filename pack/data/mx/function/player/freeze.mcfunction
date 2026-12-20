gamemode adventure @s
clear @s
effect clear @s
effect give @s minecraft:instant_health 1 6 true
effect give @s minecraft:saturation 1 6 true
attribute @s minecraft:movement_speed base set 0
attribute @s minecraft:jump_strength base set 0
scoreboard players set @s mxDied 0
function mx:player/spawn
