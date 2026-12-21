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
