execute unless score #blue mxSys = #need mxSys run return 0
execute unless score #red mxSys = #need mxSys run return 0
execute if entity @a[scores={mxBuildA=1..}] run function mx:trim
execute if entity @a[scores={mxBuildR=1..}] run function mx:trim
# Also check the boundary if the builder left on the same tick.
execute if score #tick mxSys matches 10 run function mx:trim
execute if score #tick mxSys matches 0 run effect give @a[tag=mxGame] minecraft:saturation 1 0 true
execute if score #tick mxSys matches 0 run kill @e[type=minecraft:arrow,nbt={inGround:1b}]
tag @a remove mxScorer
execute as @e[type=minecraft:player,tag=mxGame] at @s run function mx:player/step
scoreboard players remove #time mxSys 1
execute if entity @a[tag=mxScorer] run return run function mx:phase/goal
execute if score #time mxSys matches ..0 run return run function mx:phase/finish
execute if score #tick mxSys matches 0 run function mx:hud
execute if score #tick mxSys matches 5 run function mx:hud
execute if score #tick mxSys matches 10 run function mx:hud
execute if score #tick mxSys matches 15 run function mx:hud
