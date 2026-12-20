execute if score #lock mxSys matches 60 run title @a actionbar {text:"3   •   On your marks",color:"yellow"}
execute if score #lock mxSys matches 40 run title @a actionbar {text:"2   •   Get ready",color:"yellow"}
execute if score #lock mxSys matches 20 run title @a actionbar {text:"1   •   Reach the other goal",color:"yellow"}
execute if score #lock mxSys matches 60 as @a at @s run playsound minecraft:block.note_block.hat master @s ~ ~ ~ 0.5 1
execute if score #lock mxSys matches 40 as @a at @s run playsound minecraft:block.note_block.hat master @s ~ ~ ~ 0.5 1
execute if score #lock mxSys matches 20 as @a at @s run playsound minecraft:block.note_block.hat master @s ~ ~ ~ 0.5 1
scoreboard players remove #lock mxSys 1
execute if score #lock mxSys matches ..0 run function mx:phase/release
