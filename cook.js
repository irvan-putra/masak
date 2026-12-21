// Shared Tangle widgets for the masak recipe collection.
Tangle.classes.TKFlag = {
  initialize: function (element, options, tangle, variable) {
    element.addEvent("click", function () {
      tangle.setValue(variable, tangle.getValue(variable) ? 0 : 1);
    });
  },
  update: function (element, value) {
    element.textContent = value ? "on" : "off";
  },
};

Tangle.classes.TKSingularPlural = {
  update: function (element, value) {
    var showIndex = value === 1 ? 0 : 1;
    element.getChildren().each(function (child, index) {
      if (index === showIndex) {
        child.style.removeProperty("display");
      } else {
        child.style.display = "none";
      }
    });
  },
};

Tangle.classes.TKDynamicRowspan = {
  update: function (element, value) {
    element.rowSpan = Math.max(1, Math.round(value));
  },
};

function joinList(items) {
  return items.length === 1
    ? items[0]
    : items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
}

// Inline drawings. The drawing is the data: every number in it is a page
// variable, and every shape that changes is set from one, so the picture and
// the sentence cannot drift apart.
Tangle.classes.TKSvgText = {
  update: function (element, value) {
    var format = element.getAttribute("data-format") || "%d";
    element.textContent = sprintf(format, value);
  },
};

Tangle.classes.TKFillHeight = {
  // A filled shape whose height is the fraction the page computed: 0 is empty,
  // 1 is full. data-bottom is the inside floor in user units, data-depth the
  // height of the inside when it is full.
  update: function (element, value) {
    var depth = parseFloat(element.getAttribute("data-depth"));
    var bottom = parseFloat(element.getAttribute("data-bottom"));
    var height = Math.max(0, Math.min(1, value)) * depth;
    element.setAttribute("height", height.toFixed(1));
    element.setAttribute("y", (bottom - height).toFixed(1));
  },
};

// The step scrubber. One ordered state per step: the recipe rows past the current
// step dim, and the states table marks the step the reader is on.
Tangle.classes.TKRange = {
  initialize: function (element, options, tangle, variable) {
    this.input = new Element("input", {
      type: "range",
      class: "TKRangeInput",
      min: options.min || 0,
      max: options.max || 1,
      step: options.step || 1,
      "aria-label": options.label || variable,
    });
    this.input.addEvent("input", function () {
      tangle.setValue(variable, parseFloat(this.input.get("value")));
    }.bind(this));
    this.input.inject(element);
  },
  update: function (element, value) {
    if (parseFloat(this.input.get("value")) !== value) {
      this.input.set("value", "" + value);
    }
  },
};

// A label picked from the markup by the value, so the words live in the page.
Tangle.classes.TKLabel = {
  update: function (element, value) {
    var labels = (element.getAttribute("data-labels") || "").split("|");
    element.textContent = labels[Math.round(value)] || "";
  },
};

Tangle.classes.TKStepRows = {
  update: function (element, value) {
    // At step 0 the reader has not started, so the card opens as the whole recipe rather
    // than greyed out; past it, the steps not reached recede.
    element.querySelectorAll("[data-step]").forEach(function (row) {
      if (value > 0 && parseFloat(row.getAttribute("data-step")) > value) {
        row.classList.add("not-yet");
      } else {
        row.classList.remove("not-yet");
      }
    });
  },
};

Tangle.classes.TKStepMark = {
  update: function (element, value) {
    element.querySelectorAll("[data-step]").forEach(function (row) {
      if (parseFloat(row.getAttribute("data-step")) === value) {
        row.classList.add("current");
        row.setAttribute("aria-current", "step");
      } else {
        row.classList.remove("current");
        row.removeAttribute("aria-current");
      }
    });
  },
};

// A choice of words rather than a number: one button per option, the chosen one pressed.
Tangle.classes.TKChoice = {
  initialize: function (element, options, tangle, variable) {
    var labels = (options.labels || "").split("|");
    this.buttons = [];
    element.setAttribute("role", "group");
    if (options.label) {
      element.setAttribute("aria-label", options.label);
    }
    for (var i = 0; i < labels.length; i++) {
      var button = new Element("button", {
        type: "button",
        "class": "choice-button",
        text: labels[i],
      });
      this.addButton(button, i + 1, tangle, variable);
      button.inject(element);
      this.buttons.push(button);
    }
  },
  addButton: function (button, value, tangle, variable) {
    button.addEvent("click", function () {
      tangle.setValue(variable, value);
    });
  },
  update: function (element, value) {
    for (var i = 0; i < this.buttons.length; i++) {
      var on = i + 1 === value;
      this.buttons[i].setAttribute("aria-pressed", on ? "true" : "false");
      if (on) {
        this.buttons[i].addClass("on");
      } else {
        this.buttons[i].removeClass("on");
      }
    }
  },
};

// A disc whose radius follows an area share: the food seen from above covers this much
// of the pan's area, so the radius is the square root of the share. data-max-r is the
// pan's radius in user units.
// A shape that sits where the page computed: the attribute named by data-attr takes
// the variable's value, so a stacked layer rides on top of the one below it.
Tangle.classes.TKSvgY = {
  update: function (element, value) {
    element.setAttribute(
      element.getAttribute("data-attr") || "y",
      Number(value).toFixed(1),
    );
  },
};

// One shape per item the page counts: the shape numbered data-index is drawn only
// while the count reaches it, so the drawing cannot claim more than the page says.
Tangle.classes.TKSvgCount = {
  update: function (element, value) {
    var index = parseFloat(element.getAttribute("data-index"));
    element.style.display = index <= value ? "" : "none";
  },
};

// A group that spreads with the food: the counted items keep their place inside the
// food's area, so they scatter across it instead of clustering in the middle.
Tangle.classes.TKSvgScale = {
  update: function (element, value) {
    var cx = element.getAttribute("data-cx") || "0";
    var cy = element.getAttribute("data-cy") || "0";
    // A spoonful of paste is a dollop, not a layer spread over the whole pan floor. Scaling it
    // by its share of the pan keeps later steps honest but draws the first spoonful at four
    // pixels, so an element may name the smallest size it is allowed to take.
    var min = parseFloat(element.getAttribute("data-min") || "0");
    var scale = Math.max(min, Math.max(0, Math.min(1, Number(value)))).toFixed(3);
    element.setAttribute(
      "transform",
      "translate(" + cx + " " + cy + ") scale(" + scale + ") translate(-" + cx + " -" + cy + ")",
    );
  },
};

Tangle.classes.TKSvgRadius = {
  update: function (element, value) {
    var max = parseFloat(element.getAttribute("data-max-r"));
    // Same floor as TKSvgScale, for a shape whose radius is what would vanish.
    var min = parseFloat(element.getAttribute("data-min-r") || "0");
    var share = Math.max(0, Math.min(1, value));
    element.setAttribute("r", Math.max(min, Math.sqrt(share) * max).toFixed(1));
  },
};
