attribute @s minecraft:movement_speed base reset
attribute @s minecraft:jump_strength base reset
gamemode adventure @s
clear @s
effect clear @s
effect give @s minecraft:instant_health 1 6 true
effect give @s minecraft:saturation 1 6 true
effect give @s minecraft:resistance 1 4 true
scoreboard players set @s mxDied 0
scoreboard players set @s mxBow 0
scoreboard players set @s mxHits 0
scoreboard players set @s mxBuildA 0
scoreboard players set @s mxBuildR 0
scoreboard players set @s mxDelay 0
item replace entity @s hotbar.0 with minecraft:iron_sword[unbreakable={},enchantments={"minecraft:knockback":1}]
item replace entity @s hotbar.1 with minecraft:bow[unbreakable={}]
item replace entity @s hotbar.2 with minecraft:diamond_pickaxe[can_break=[{blocks:"#mx:placed"}],enchantments={"minecraft:efficiency":3},unbreakable={}]
item replace entity @s hotbar.5 with minecraft:golden_apple 8
item replace entity @s hotbar.8 with minecraft:arrow
execute if entity @s[team=mxBlue] run function mx:player/blue
execute if entity @s[team=mxRed] run function mx:player/red
