function mx:erase
scoreboard players operation #need mxSys = #blue mxSys
scoreboard players set #winner mxSys 0
scoreboard players set Blue mxScore 0
scoreboard players set Red mxScore 0
scoreboard players set @a mxGoals 0
scoreboard players set @a mxFalls 0
scoreboard players operation #time mxSys = #seconds mxSys
scoreboard players operation #time mxSys *= #20 mxSys
scoreboard players add #since mxSys 1
function mx:phase/lock
tellraw @a [{text:"MineX  •  ",bold:true,color:"gold"},{score:{name:"#need",objective:"mxSys"},color:"aqua"},{text:" vs ",color:"white",bold:false},{score:{name:"#need",objective:"mxSys"},color:"red"},{text:"    Target ",color:"gray",bold:false},{score:{name:"#limit",objective:"mxSys"},color:"yellow"}]
