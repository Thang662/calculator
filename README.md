# Leo Cast Time Calculator

A static GitHub Pages calculator that ports the supplied `leo_cast_time` function to JavaScript.
It supports base attack speed, a separate base buff, one or many additional
flat / percent attack speed buffs, attack speed debuff applied last, mana
debuff, separate result windows for each additional buff, and decreasing
in-game cast times assuming the simulation starts at 60 seconds.
Attack intervals are rounded up to the next `0.05s`, each cast has a `0.2s`
windup before the skill fires, and the post-cast attack happens immediately
after the skill delay.

## Use

Open `index.html` in a browser, or publish the repository through GitHub Pages.

## GitHub Pages

1. Push this folder to a GitHub repository.
2. In GitHub, open **Settings > Pages**.
3. Set the source to the `master` branch and `/ (root)`.
4. Save, then open the Pages URL GitHub provides.
