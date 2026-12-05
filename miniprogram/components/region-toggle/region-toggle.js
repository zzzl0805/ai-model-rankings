Component({
  properties: {
    value: { type: String, value: 'all' },
    total: { type: Number, value: 0 },
    domestic: { type: Number, value: 0 }
  },
  methods: {
    onTap: function (e) {
      var v = e.currentTarget.dataset.value;
      if (v === this.data.value) return;
      this.triggerEvent('change', { value: v });
    }
  }
});
