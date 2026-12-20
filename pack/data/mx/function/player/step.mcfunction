execute if score @s mxDied matches 1.. run return run function mx:player/respawn
execute unless entity @s[x=-65,y=67,z=-24,dx=130,dy=54,dz=48] run return run function mx:player/respawn
execute if score @s mxHits matches 1.. run effect clear @s minecraft:resistance
execute if score @s mxHits matches 1.. run scoreboard players set @s mxHits 0
# One arrow at a time. Start the cooldown on release.
execute store result score @s mxAmmo run clear @s minecraft:arrow 0
execute if score @s mxBow matches 1.. run scoreboard players operation @s mxDelay = #reload mxSys
execute if score @s mxBow matches 1.. run scoreboard players set @s mxBow 0
execute if score @s mxDelay matches 1.. if score @s mxAmmo matches 1.. run clear @s minecraft:arrow
execute if score @s mxDelay matches 0 if score @s mxAmmo matches 2.. run clear @s minecraft:arrow
execute if score @s mxDelay matches 0 unless score @s mxAmmo matches 1 run function mx:player/reload
execute if score @s mxDelay matches 1.. run scoreboard players remove @s mxDelay 1
execute if entity @s[team=mxBlue,x=-45,y=75,z=-1,dx=2,dy=3,dz=2] run return run function mx:player/respawn
execute if entity @s[team=mxRed,x=43,y=75,z=-1,dx=2,dy=3,dz=2] run return run function mx:player/respawn
execute if entity @s[team=mxRed,x=-45,y=75,z=-1,dx=2,dy=3,dz=2] run tag @s add mxScorer
execute if entity @s[team=mxBlue,x=43,y=75,z=-1,dx=2,dy=3,dz=2] run tag @s add mxScorer
