# Keep any item the player moved into the arrow slot.
execute if items entity @s hotbar.8 * run return run give @s minecraft:arrow
item replace entity @s hotbar.8 with minecraft:arrow
