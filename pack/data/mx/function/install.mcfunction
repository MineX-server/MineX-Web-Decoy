# Run from the console of an empty dedicated instance. Reinstall to repair the map.
data modify storage mx:match ready set value 0b
scoreboard objectives add mx trigger
scoreboard objectives add mxSys dummy
scoreboard objectives add mxScore dummy {text:"MineX  •  Web Decoy",color:"gold",bold:true}
scoreboard objectives add mxSlot dummy
scoreboard objectives add mxDied deathCount
scoreboard objectives add mxExit minecraft.custom:minecraft.leave_game
scoreboard objectives add mxBow minecraft.used:minecraft.bow
scoreboard objectives add mxAmmo dummy
scoreboard objectives add mxDelay dummy
scoreboard objectives add mxBuildA minecraft.used:minecraft.blue_concrete
scoreboard objectives add mxBuildR minecraft.used:minecraft.red_concrete
scoreboard objectives add mxClock dummy
scoreboard objectives add mxHits minecraft.custom:minecraft.damage_dealt
scoreboard objectives add mxGoals dummy
scoreboard objectives add mxFalls dummy
scoreboard objectives add mxWait dummy
scoreboard objectives add mxBoot dummy
team add mxBlue {text:"Blue",color:"aqua"}
team add mxRed {text:"Red",color:"red"}
team modify mxBlue color aqua
team modify mxRed color red
team modify mxBlue friendlyFire false
team modify mxRed friendlyFire false
team modify mxBlue collisionRule never
team modify mxRed collisionRule never
gamerule immediate_respawn true
gamerule keep_inventory true
gamerule natural_health_regeneration false
gamerule advance_weather false
gamerule advance_time false
gamerule pvp false
gamerule fall_damage false
gamerule locator_bar false
gamerule spawn_mobs false
gamerule show_advancement_messages false
gamerule show_death_messages false
gamerule send_command_feedback false
gamerule block_drops false
gamerule entity_drops false
gamerule respawn_radius 0
gamerule spectators_generate_chunks false
weather clear
time set 5000
setworldspawn 0 80 0
forceload add -64 -32 63 31
scoreboard players set #size mxSys 0
scoreboard players add #boot mxSys 1
# The only match target. Every client, page and controller reads it from the server.
scoreboard players set #limit mxSys 5
scoreboard players set #reload mxSys 70
scoreboard players set #seconds mxSys 900
scoreboard players set #20 mxSys 20
scoreboard players set #60 mxSys 60
scoreboard players set #tick mxSys 0
scoreboard players set #since mxSys 0
scoreboard players set Blue mxScore 0
scoreboard players set Red mxScore 0
scoreboard players operation Target mxScore = #limit mxSys
scoreboard players display name Blue mxScore {text:"◆ Blue",color:"aqua"}
scoreboard players display name Red mxScore {text:"◆ Red",color:"red"}
scoreboard players display name Target mxScore {text:"First to",color:"yellow"}
scoreboard objectives setdisplay sidebar mxScore
schedule function mx:prepare 1s replace
