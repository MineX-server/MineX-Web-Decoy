scoreboard players set @s mxSlot 0
execute if score @s mxSlot matches 0 unless entity @a[tag=mxGame,team=mxBlue,scores={mxSlot=1}] run scoreboard players set @s mxSlot 1
execute if score @s mxSlot matches 0 unless entity @a[tag=mxGame,team=mxBlue,scores={mxSlot=2}] run scoreboard players set @s mxSlot 2
execute if score @s mxSlot matches 0 unless entity @a[tag=mxGame,team=mxBlue,scores={mxSlot=3}] run scoreboard players set @s mxSlot 3
execute if score @s mxSlot matches 0 unless entity @a[tag=mxGame,team=mxBlue,scores={mxSlot=4}] run scoreboard players set @s mxSlot 4
spawnpoint @s -34 80 0
