<!-- Source note for https://vanipy.com/masak/chocolate-chart/ . AI-written (Instinct); not everything reviewed by Irvan. -->

# Chocolate Chart: a bar chart made of chocolate, measured and refitted

[masak](../) / Chocolate Chart

Irvan sent the project page on 18 Dec 2026 with "Kaji this and add it into food recipes". The page, the repository and the data published with it were read, and the two scripts were re-run here. The video was not watched.

## What it is

- **Who and when.** Dr Sam Wilson, who runs [Nerate](https://nerate.co.uk/) (data visualisation training and consulting) and makes videos about charts. The [project page](https://samwilson.site/projects/chocolate-chart/) is dated December 2026; the [code](https://github.com/moresamwilson/chocolate-chart) is MIT; there is a video at <https://youtu.be/skAH_cWLVkQ>.
- **The idea.** A chocolate bar where each square is a different colour, each from its own ingredient combination. He wrote to 19 Belgian chocolatiers; one replied, [Passion Chocolat](https://www.passionchocolat.be/en), and did not think it would be possible. The plan came down to one variable per row: one cocoa mass concentration, eight rows, so the bar reads as a column of colour steps.
- **Why these chocolates.** Most chocolate states only total cocoa, which is cocoa mass plus cocoa butter; it is the mass that gives the brown. Callebaut publishes both per product. White callets W2: 0% cocoa mass, 29.5% cocoa butter, 23.5% milk powder. Dark 70-30-38: 71% cocoa mass. Blending the two gives any concentration from 0 to 71.
- **The mould.** Three bars of 123 × 76 × 10 mm, eight rows each, with 3D printed dividers held by magnets so one row is poured at a time. Each row is a 50 g mixture tempered through 45 °C, down to 30 °C, back to 35 °C.

## The first bar, and why it failed

Lightness is the row mean of the nine squares in that row, in OKLab (0 black, 1 white).

| Row | White (g) | Dark (g) | Cocoa mass | Lightness |
| --- | --------- | -------- | ---------- | --------- |
| 1   | 50        | 0        | 0%         | 0.94      |
| 2   | 42.5      | 7.5      | 10.7%      | 0.59      |
| 3   | 36        | 14       | 19.9%      | 0.52      |
| 4   | 29        | 21       | 29.8%      | 0.48      |
| 5   | 22        | 28       | 39.8%      | 0.47      |
| 6   | 15        | 35       | 49.7%      | 0.45      |
| 7   | 8         | 42       | 59.6%      | 0.43      |
| 8   | 0         | 50       | 71%        | 0.41      |

Almost all of the change is in the first step, 0.94 down to 0.59 at 10.7% cocoa mass; the remaining sixty points of cocoa mass move lightness by less than twenty. Equal steps of the ingredient are not equal steps of colour.

## How the colour was measured

One frame for all three bars of a batch, so every square met the same light. Then: white-balance against the paper in linear light; find each bar's corners by a principal-component fit, so a tilt in the photo is fine; eight rows by three squares per bar; the median of the middle 40% of each square, because the bevelled edges catch the light and the median ignores the odd speck or air bubble; and finally sRGB to linear to OKLab, since equal steps in red, green and blue are not equal steps to the eye.

Nearly all of the difference between white and dark chocolate is lightness: across the row means of the first bar, lightness spans 0.53 while the two hue numbers span 0.063 and 0.058. One number per row is enough, which is why the chart is one-dimensional.

Re-running `1_measure_colours.py` on the two published photos rebuilt `data/squares.csv` exactly: all 144 rows, the same hex for every square, the same lightness to four decimals.

## The model, and running it backwards

`L = floor + drop / (1 + c / half)`, where `c` is cocoa mass in percent, `floor` is the lightness it levels off towards, `drop` is how far it falls from white to get there, and `half` is the concentration at which half the drop has happened.

Fitted to the first bar's 72 squares: `0.378 + 0.565 / (1 + c / 6.50)`, RMS error 0.056. It levels off at 0.38, falls 0.57 from the white, and is halfway down by 6.5% cocoa mass, which is why the first bar went brown in its first row.

Then the model backwards: split the lightness between white and dark into eight equal steps and read off the concentration each needs. The second bar: 0%, 1.4%, 3.6%, 5.7%, 7.8%, 12.8%, 24.9%, 71%. Most of the bar sits below 15%, and row two is one gram of dark chocolate in 50, where half a gram is a third of a step and the kitchen scale sets the resolution.

| Row | White (g) | Dark (g) | Cocoa mass | Lightness |
| --- | --------- | -------- | ---------- | --------- |
| 1   | 50        | 0        | 0%         | 0.94      |
| 2   | 49        | 1        | 1.4%       | 0.79      |
| 3   | 47.5      | 2.5      | 3.6%       | 0.71      |
| 4   | 46        | 4        | 5.7%       | 0.64      |
| 5   | 44.5      | 5.5      | 7.8%       | 0.58      |
| 6   | 41        | 9        | 12.8%      | 0.53      |
| 7   | 32.5      | 17.5     | 24.9%      | 0.45      |
| 8   | 0         | 50       | 71%        | 0.32      |

The second bar is visibly even where the first was not, and still not perfect: its rows came out darker than planned, most of all row two. Refitting to all 144 squares from both bars gives `0.369 + 0.565 / (1 + c / 5.44)`, RMS 0.058, a curve that darkens faster at the bottom where the first bar had no data at all. No third bar was made.

The chart on the page is ours, drawn from the author's published `data/squares.csv`; the fit and both RMS errors were recomputed here and match the repository.

## What holds up

- **The premise is demonstrated, not asserted.** The first bar proves colour is not linear in cocoa mass in its own measurements, before any model exists.
- **The whole thing reproduces.** Two photos in, 144 measurements out, byte for byte; then three fitted numbers, then a recipe. Every step is a script in an MIT-licensed repository.
- **The measurement is cheap.** A phone camera, white paper and a perceptual colour space do the work; no spectrophotometer.
- **The transfer function is the deliverable.** Three numbers describe how this material responds, and anyone with the same two chocolates can pick a colour and read off the concentration.
- **The honesty is in the repository.** The README says the second bar was made from an earlier analysis run on a single bar, that the masses in the table are what actually went into the bowl, and that they differ again because the scales could not weigh 1.1 g.

## What does not hold

- **The photograph is a variable as large as the recipe.** The same 71% chocolate measured 0.413 in the first batch's photo and 0.315 in the second's. That 0.098 is bigger than the whole spread of the first bar from row three to row eight (0.107). The author names it and puts it down to lighting and sheen; the numbers say it is one of the two things the curve is fitting.
- **The refined curve cannot reach its own data.** It levels off at 0.369, but one of the measurements it was fitted to is 0.315. At 71% it predicts 0.409, which is the first photo's dark row almost exactly. The all-bars fit is close to the first bar's curve with the second bar's bottom row treated as noise it cannot accommodate.
- **The noise is the same size as a step.** The fit's RMS error is 0.056 to 0.058 per square; an even step is 0.075 by the refined curve, 0.09 as the second bar came out. One step is about one and a half times the model's error, and the nine squares in a row vary by 0.005 to 0.074. "Row two came out darker than planned" is inside what this method can resolve.
- **One sentence in the README does not match the code.** It says "the version here uses all three bars and asks for 1.0, 2.3, 4.2, 7.1, 12.3 and 23.8%". Those are the first-batch fit's numbers; run as shipped, the all-bars fit asks 0.8, 2.0, 3.6, 6.2, 10.7 and 21.2%.
- **Smaller slips.** The page gives the drop as 0.56 where the fit prints 0.565 and the README rounds it to 0.57. Eight rows is eight points: this is a colour scale, not a chart of a dataset; the data are the material's own response to one variable.

## What is worth taking

- **Invert the medium, not the input.** When the output channel is non-linear, measure its transfer function and invert it to place your steps; the same question the [progress visuals note](https://vanipy.com/kaji/progress-visuals/) asks about interfaces.
- **Measure in a perceptual space.** OKLab is small enough to drop into any project and turns "does this look like a bigger jump" into arithmetic.
- **A sampling protocol worth copying.** One frame for all samples, a white balance on something known to be neutral, and the median of the middle of each patch. The test that it is written down properly is that the script rebuilds its own CSV.
- **Fix the rig before trusting the fit.** Two photos moved the dark end by 0.1; one light, one distance, or a reference patch in frame would have removed most of the residual, and cost less than a second batch of chocolate.
- **Publish the difference between the plan and the bowl.** Most projects show the model's output as if it were the thing that was made.

## For the collection

The recipe is real: eight rows of 50 g, the grams of white and dark for each, and a tempering step per row. It would fit [this collection](https://vanipy.com/masak/) as a ninth entry, with the colour scale as a column and the row concentrations quoted from his model.

It is a reference note rather than a dish today. [Issue #1](https://github.com/irvan-putra/masak/issues/1) tracks the entry, and three things have to happen first: our own photographs (every dish page carries freely licensed photos credited beside the picture), one kitchen test (tempering is the step that fails visibly), and a note that the method depends on Callebaut publishing cocoa mass and cocoa butter separately, which most bars do not.

## Open

- The video was not watched; the page, repository, data and code were.
- `1_measure_colours.py` reproduced `squares.csv` exactly, but the photos were not re-shot, so the rig itself was not tested.
- The earlier single-bar analysis that set the second batch was not published, so how far the second bar missed its own plan cannot be checked against what was planned.
- `2_fit_model.py` was run as shipped. Neither the code nor we computed confidence intervals on the three parameters, so the uncertainty on floor, drop and half is unknown here.
- No third bar exists, so the refined model is untested. The author asks for one.

## Sources

- [Chocolate Chart](https://samwilson.site/projects/chocolate-chart/), Sam Wilson, December 2026.
- [moresamwilson/chocolate-chart](https://github.com/moresamwilson/chocolate-chart), MIT: `1_measure_colours.py`, `2_fit_model.py`, `oklab.py`, `data/squares.csv`, `data/recipes.csv`, the two photos, and the README notes on the second batch and on photo dependence.
- [samwilson.site](https://samwilson.site/) for who he is.
- [A perceptual color space for image processing](https://bottosson.github.io/posts/oklab/), Björn Ottosson, 2020.
- Barry Callebaut product specifications for the white callets (W2, 15 Aug 2024) and the dark callets (70-30-38, 29 Sep 2021), linked from the project page.
- Levenberg (1944) and Marquardt (1963), the least-squares method behind the fit, cited on the project page.

Live page: <https://vanipy.com/masak/chocolate-chart/>
