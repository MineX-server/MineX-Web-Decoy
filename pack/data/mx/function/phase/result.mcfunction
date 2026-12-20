execute if score #tick mxSys matches 0 run function mx:phase/score
scoreboard players remove #wait mxSys 1
execute if score #wait mxSys matches ..0 run function mx:phase/close
